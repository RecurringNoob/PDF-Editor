import React, { useState, useCallback, useEffect, useRef } from 'react';
import { X, ScanText } from 'lucide-react';
import Header from './components/layout/Header';
import Toolbar from './components/layout/Toolbar';
import PropertiesPanel from './components/layout/PropertiesPanel';
import Canvas from './components/canvas/Canvas';
import { usePDF } from './hooks/usePDF';
import { useAnnotations } from './hooks/useAnnotations';
import { useHistory } from './hooks/useHistory';
import { useOCR } from './hooks/useOCR';
import { usePageLines } from './hooks/usePageLines';
import { getNativeLines, isScannedPage } from './utils/textLines';
import { exportAnnotatedPDF, exportPageAsImage, deriveFilename } from './utils/export';
import {
  DEFAULT_COLORS,
  STROKE_WIDTH_LIMITS,
  FONT_SIZE_LIMITS,
  OPACITY_LIMITS,
  OCR_LANGUAGES,
} from './constants';

const isTypingTarget = (el) =>
  el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

const App = () => {
  // PDF management
  const {
    pdfDoc,
    fileName,
    currentPage,
    totalPages,
    scale,
    isLoading,
    error: pdfError,
    loadFile,
    goToPage,
    zoomIn,
    zoomOut,
    clearError,
  } = usePDF();

  // Annotation management
  const {
    annotations,
    selectedId,
    addAnnotation,
    updateAnnotation,
    deleteAnnotation,
    selectAnnotation,
    deselectAnnotation,
    setAnnotations,
  } = useAnnotations(currentPage);

  // History management
  const { canUndo, canRedo, saveState, undo, redo, clearHistory } = useHistory();

  // OCR + editable text lines for the current page
  const ocr = useOCR(pdfDoc);
  const pageLines = usePageLines(pdfDoc, currentPage, ocr.results[currentPage]);

  // UI state
  const [currentTool, setCurrentTool] = useState('select');
  const [showProperties, setShowProperties] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'error' | 'warning', text }

  // Style state
  const [selectedColor, setSelectedColor] = useState(DEFAULT_COLORS[1]);
  const [strokeWidth, setStrokeWidth] = useState(STROKE_WIDTH_LIMITS.DEFAULT);
  const [fontSize, setFontSize] = useState(FONT_SIZE_LIMITS.DEFAULT);
  const [opacity, setOpacity] = useState(OPACITY_LIMITS.DEFAULT);

  const currentStyle = { color: selectedColor, strokeWidth, fontSize, opacity };

  // Surface PDF loading errors (previously they were swallowed silently)
  useEffect(() => {
    if (pdfError) setNotice({ type: 'error', text: pdfError });
  }, [pdfError]);

  const showError = useCallback((text) => setNotice({ type: 'error', text }), []);

  const dismissNotice = () => {
    setNotice(null);
    clearError();
  };

  // ---- Handlers --------------------------------------------------------------
  const handleFileUpload = useCallback(
    async (file) => {
      const loaded = await loadFile(file);
      if (loaded) {
        setAnnotations([]);
        deselectAnnotation();
        clearHistory();
        setNotice(null);
      }
    },
    [loadFile, setAnnotations, deselectAnnotation, clearHistory]
  );

  const handleToolChange = useCallback(
    (tool) => {
      setCurrentTool(tool);
      if (tool !== 'select') deselectAnnotation();
    },
    [deselectAnnotation]
  );

  const handleAnnotationCreate = useCallback(
    (annotationData) => {
      saveState(annotations);
      addAnnotation(annotationData);
    },
    [annotations, saveState, addAnnotation]
  );

  // Re-editing a line: setting its text back to the original simply removes the edit
  const handleAnnotationUpdate = useCallback(
    (id, newText) => {
      const target = annotations.find((a) => a.id === id);
      if (!target || newText === target.text) return;
      saveState(annotations);
      if (newText === target.oldText) deleteAnnotation(id);
      else updateAnnotation(id, { text: newText });
    },
    [annotations, saveState, updateAnnotation, deleteAnnotation]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedId == null) return;
    saveState(annotations);
    deleteAnnotation(selectedId);
  }, [selectedId, annotations, saveState, deleteAnnotation]);

  const handleUndo = useCallback(() => {
    const previous = undo(annotations);
    if (previous) {
      setAnnotations(previous);
      deselectAnnotation();
    }
  }, [annotations, undo, setAnnotations, deselectAnnotation]);

  const handleRedo = useCallback(() => {
    // Note: no saveState() here - redo() already moves the current state onto the
    // undo stack, and saveState() would wipe the rest of the redo stack.
    const next = redo(annotations);
    if (next) {
      setAnnotations(next);
      deselectAnnotation();
    }
  }, [annotations, redo, setAnnotations, deselectAnnotation]);

  // Keyboard shortcuts. The listener is registered once and reads the latest
  // handlers through a ref, so it can never act on stale state.
  const shortcutHandlers = useRef({});
  useEffect(() => {
    shortcutHandlers.current = {
      selectedId,
      handleDeleteSelected,
      handleUndo,
      handleRedo,
    };
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if (isTypingTarget(e.target)) return; // leave text fields alone
      const { selectedId: sel, handleDeleteSelected: del, handleUndo: undoFn, handleRedo: redoFn } =
        shortcutHandlers.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if ((e.key === 'Delete' || e.key === 'Backspace') && sel != null) {
        e.preventDefault();
        del();
      } else if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoFn();
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redoFn();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // ---- OCR ---------------------------------------------------------------------
  const handleRunOcr = useCallback(
    async (scope) => {
      const wanted = scope === 'all' ? Array.from({ length: totalPages }, (_, i) => i + 1) : [currentPage];
      const needOcr = [];
      for (const page of wanted) {
        if (ocr.results[page]) continue;
        // Only scans need OCR; running it on real text would duplicate that text
        if (isScannedPage(await getNativeLines(pdfDoc, page))) needOcr.push(page);
      }
      if (!needOcr.length) {
        setNotice({
          type: 'warning',
          text: scope === 'all'
            ? 'No pages need OCR: they already have selectable text or have been recognized.'
            : 'This page already has selectable text or has been recognized.',
        });
        return;
      }
      setNotice(null);
      const { errors } = await ocr.run(needOcr);
      if (errors.length) showError(`OCR failed on ${errors[0]}`);
    },
    [pdfDoc, totalPages, currentPage, ocr, showError]
  );

  // ---- Export ------------------------------------------------------------------
  const runExport = useCallback(async (task) => {
    setIsExporting(true);
    try {
      const result = await task();
      if (result?.warnings?.length) {
        setNotice({ type: 'warning', text: result.warnings.join(' ') });
      }
    } catch (err) {
      showError(`Export failed: ${err.message}`);
    } finally {
      setIsExporting(false);
    }
  }, [showError]);

  const handleDownloadImage = useCallback(
    () =>
      runExport(() =>
        exportPageAsImage({
          pdfDoc,
          pageNumber: currentPage,
          annotations,
          filename: deriveFilename(fileName, `page-${currentPage}`, 'png'),
        })
      ),
    [runExport, pdfDoc, currentPage, annotations, fileName]
  );

  const handleDownloadPDF = useCallback(
    () =>
      runExport(() =>
        exportAnnotatedPDF({
          pdfDoc,
          annotations,
          ocrResults: ocr.results,
          filename: deriveFilename(fileName, 'annotated', 'pdf'),
        })
      ),
    [runExport, pdfDoc, annotations, ocr.results, fileName]
  );

  return (
    <div className="flex flex-col h-screen bg-gray-900 text-white overflow-hidden font-sans">
      <Header
        scale={scale}
        onZoomIn={() => zoomIn()}
        onZoomOut={() => zoomOut()}
        onDownloadImage={handleDownloadImage}
        onDownloadPDF={handleDownloadPDF}
        disabled={!pdfDoc || isExporting}
        isExporting={isExporting}
      />

      {notice && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-4 px-6 py-2 text-sm shrink-0 ${
            notice.type === 'error' ? 'bg-red-900/70 text-red-100' : 'bg-yellow-900/70 text-yellow-100'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={dismissNotice} aria-label="Dismiss message" className="shrink-0 opacity-80 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pageLines.isScanned && !pageLines.hasOcr && !ocr.isRunning && (
        <div className="flex items-center justify-between gap-4 px-6 py-2 text-sm shrink-0 bg-blue-900/60 text-blue-100" data-testid="scan-banner">
          <span className="flex items-center gap-2">
            <ScanText className="w-4 h-4 shrink-0" />
            This page looks scanned: it has no selectable text. Run OCR to search and edit it.
          </span>
          <button
            onClick={() => handleRunOcr('page')}
            className="shrink-0 px-3 py-1 bg-blue-600 hover:bg-blue-500 rounded-md transition-colors"
          >
            Run OCR on this page
          </button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <Toolbar
          currentTool={currentTool}
          onToolChange={handleToolChange}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canUndo={canUndo}
          canRedo={canRedo}
        />

        <Canvas
          pdfDoc={pdfDoc}
          currentPage={currentPage}
          scale={scale}
          isLoading={isLoading}
          onFileUpload={handleFileUpload}
          onError={showError}
          currentTool={currentTool}
          annotations={annotations}
          selectedAnnotationId={selectedId}
          onAnnotationSelect={(id) => (id == null ? deselectAnnotation() : selectAnnotation(id))}
          onAnnotationCreate={handleAnnotationCreate}
          onAnnotationUpdate={handleAnnotationUpdate}
          onNotice={setNotice}
          lines={pageLines.lines}
          emptyReason={pageLines.emptyReason}
          linesLoading={pageLines.isLoading}
          currentStyle={currentStyle}
        />

        <PropertiesPanel
          showProperties={showProperties}
          onToggleProperties={() => setShowProperties(!showProperties)}
          hasSelection={selectedId != null}
          onDeleteSelection={handleDeleteSelected}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={goToPage}
          selectedColor={selectedColor}
          onColorChange={setSelectedColor}
          strokeWidth={strokeWidth}
          onStrokeWidthChange={setStrokeWidth}
          fontSize={fontSize}
          onFontSizeChange={setFontSize}
          opacity={opacity}
          onOpacityChange={setOpacity}
          ocr={{
            languages: OCR_LANGUAGES,
            language: ocr.language,
            onLanguageChange: ocr.setLanguage,
            isRunning: ocr.isRunning,
            progress: ocr.progress,
            recognizedPages: Object.keys(ocr.results).length,
            onRunPage: () => handleRunOcr('page'),
            onRunAll: () => handleRunOcr('all'),
            onCancel: ocr.cancel,
          }}
        />
      </div>
    </div>
  );
};

export default App;
