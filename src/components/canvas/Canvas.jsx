import React, {
  useRef, useEffect, useLayoutEffect, useCallback, useMemo, useState,
} from 'react';
import { Upload } from 'lucide-react';
import { findHandle, resizePatch } from '../../utils/annotationResize';
import { createSampleFile } from '../../utils/sample';
import {
  TOOLS, HIT_DETECTION_TOLERANCE, FREEHAND, FONT_FAMILIES, DRAG_START_DISTANCE,
} from '../../constants';
import { getPagePoint, isPointInAnnotation, calculateDistance } from '../../utils/geometry';
import { buildAnnotation, buildTextAnnotation, buildTextEdit } from '../../utils/annotations';
import { renderAnnotations, renderDraft, renderHover } from '../../utils/rendering';
import { translateAnnotation, isMovable } from '../../utils/annotationMove';
import { findLineAt } from '../../utils/textLines';
import { sampleRegion } from '../../utils/sampling';
import { startPageRender, getPixelRatio, isCancelledError } from '../../utils/pdf';
import TextInput from './TextInput';

/**
 * Three stacked canvases:
 *   pdf    - the rendered PDF page. Re-rendered ONLY when the document, page or
 *            zoom changes - never while annotating.
 *   anno   - committed annotations. Redrawn when annotations/selection change.
 *   draft  - the shape being dragged right now (being drawn, or being moved).
 *            Cleared and redrawn once per animation frame, so a drag costs O(1
 *            shape), not O(all annotations).
 * The draft canvas sits on top and receives pointer events.
 */
const Canvas = ({
  pdfDoc,
  currentPage,
  scale,
  isLoading,
  onFileUpload,
  onError,
  currentTool,
  annotations,
  selectedAnnotationId,
  onAnnotationSelect,
  onAnnotationCreate,
  onAnnotationUpdate,
  onAnnotationMove,
  onAnnotationResize,
  onNotice,
  lines,
  emptyReason,
  linesLoading,
  currentStyle,
}) => {
  const pdfCanvasRef = useRef(null);
  const annoCanvasRef = useRef(null);
  const draftCanvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const draftRef = useRef(null);
  const rafRef = useRef(0);

  // What the pdf canvas currently shows: which page, at what zoom, how big.
  const [layout, setLayout] = useState(null);
  const [textInput, setTextInput] = useState(null);
  const [editor, setEditor] = useState(null); // line currently being re-typed
  const hoverRef = useRef(null);

  // Moving an annotation with the Select tool. The ref holds the gesture; the state only
  // changes when a drag starts or ends, so the page is not re-rendered on every move.
  const moveRef = useRef(null); // { id, original, start, pointerId, dx, dy, moved }
  const [draggingId, setDraggingId] = useState(null);

  // ---- 1. Render the PDF page (cancellable, double-buffered) --------------
  useEffect(() => {
    if (!pdfDoc) return undefined;

    const render = startPageRender(pdfDoc, currentPage, {
      zoom: scale,
      pixelRatio: getPixelRatio(),
    });
    let cancelled = false;

    render.promise
      .then(({ canvas, width, height, outputScale }) => {
        if (cancelled) {
          canvas.width = 0;
          return;
        }
        const target = pdfCanvasRef.current;
        if (!target) return;
        target.width = canvas.width;
        target.height = canvas.height;
        target.getContext('2d').drawImage(canvas, 0, 0);
        canvas.width = 0; // release the buffer's memory right away

        setLayout({
          page: currentPage,
          scale,
          outputScale,
          cssWidth: width * scale,
          cssHeight: height * scale,
        });
      })
      .catch((err) => {
        if (!cancelled && !isCancelledError(err)) {
          onError?.(`Failed to render page: ${err.message}`);
        }
      });

    return () => {
      cancelled = true;
      render.cancel();
    };
  }, [pdfDoc, currentPage, scale, onError]);

  // The overlay may only show annotations for the page that is actually on screen
  const visibleAnnotations = useMemo(
    () => (layout ? annotations.filter((a) => a.page === layout.page) : []),
    [annotations, layout]
  );

  // Page, zoom and layout are all in sync: safe to accept input
  const isInteractive =
    !!layout && layout.page === currentPage && layout.scale === scale;

  // ---- 2. Size the overlay canvases whenever the page layout changes ------
  useLayoutEffect(() => {
    if (!layout) return;
    const width = Math.round(layout.cssWidth * layout.outputScale);
    const height = Math.round(layout.cssHeight * layout.outputScale);
    for (const canvas of [annoCanvasRef.current, draftCanvasRef.current]) {
      if (canvas && (canvas.width !== width || canvas.height !== height)) {
        canvas.width = width;
        canvas.height = height;
      }
    }
  }, [layout]);

  // ---- 3. Redraw committed annotations when they (or the layout) change ---
  useLayoutEffect(() => {
    if (!layout || !annoCanvasRef.current) return;
    // The annotation being dragged is drawn on the draft canvas instead, so it is not shown twice
    const shown = draggingId == null ? visibleAnnotations : visibleAnnotations.filter((a) => a.id !== draggingId);
    renderAnnotations(annoCanvasRef.current, shown, {
      pixelScale: layout.outputScale,
      selectedId: selectedAnnotationId,
    });
  }, [layout, visibleAnnotations, selectedAnnotationId, draggingId]);

  // ---- Draft (in-progress shape) rendering, throttled to one per frame ----
  const drawDraft = useCallback(() => {
    rafRef.current = 0;
    const draft = draftRef.current;
    const canvas = draftCanvasRef.current;
    if (!canvas || !layout) return;

    const move = moveRef.current;
    if (move?.moved) {
      // Preview of the annotation at its dragged position, still showing as selected
      const moved = move.handle
        ? { ...move.original, ...resizePatch(move.original, move.handle, move.dx, move.dy) }
        : translateAnnotation(move.original, move.dx, move.dy);
      renderAnnotations(canvas, [moved], { pixelScale: layout.outputScale, selectedId: moved.id });
      return;
    }

    if (!draft) {
      // No drag in progress: show (or clear) the hover outline of the Edit Text tool
      renderHover(canvas, hoverRef.current, layout.outputScale);
      return;
    }
    const preview = buildAnnotation(draft.tool, draft.start, draft.current, draft.path, draft.style, {
      preview: true,
    });
    renderDraft(canvas, preview, layout.outputScale);
  }, [layout]);

  const scheduleDraft = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(drawDraft);
  }, [drawDraft]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      // Reset too: otherwise a cancelled frame leaves a stale id behind and
      // scheduleDraft() would think a frame is still pending (React StrictMode
      // runs this cleanup once on mount in development).
      rafRef.current = 0;
    },
    []
  );

  // Drop the hover outline when switching away from the Edit Text tool
  useEffect(() => {
    hoverRef.current = null;
    scheduleDraft();
  }, [currentTool, scheduleDraft]);

  // ---- Edit Text tool ------------------------------------------------------
  const openLineEditor = (point, tolerance) => {
    // Clicking a line that was already edited re-opens that edit
    const existing = [...visibleAnnotations]
      .reverse()
      .find((a) => a.type === 'textedit' && isPointInAnnotation(point.x, point.y, a, tolerance));
    if (existing) {
      setEditor({ id: existing.id, spec: existing, text: existing.text, original: existing.oldText, sample: existing });
      return;
    }

    if (linesLoading) {
      onNotice?.({ type: 'warning', text: 'Still reading the text on this page…' });
      return;
    }
    const line = findLineAt(lines, point.x, point.y);
    if (!line) {
      const text = lines.length
        ? 'No text there. Click directly on a line of text.'
        : emptyReason === 'rotated'
          ? "The text on this page is rotated or skewed, which can't be edited yet."
          : 'No editable text found on this page. If it is a scan, run OCR first.';
      onNotice?.({ type: 'warning', text });
      return;
    }

    // Read the real paper/ink colours so the replacement blends in
    const sample = sampleRegion(pdfCanvasRef.current, layout.outputScale, {
      x: line.x0 - 2,
      y: line.coverTop,
      width: line.x1 - line.x0 + 4,
      height: line.coverBottom - line.coverTop,
    });
    hoverRef.current = null;
    scheduleDraft();
    setEditor({ line, spec: line, text: line.text, original: line.text, sample });
  };

  const handleEditSubmit = () => {
    const current = editor;
    setEditor(null);
    if (!current) return;
    if (current.id != null) onAnnotationUpdate?.(current.id, current.text);
    else if (current.text !== current.original) {
      onAnnotationCreate?.(buildTextEdit(current.line, current.text, current.sample));
    }
  };

  const handleEditCancel = () => setEditor(null);

  // ---- Pointer handling ----------------------------------------------------
  const handlePointerDown = (e) => {
    if (!isInteractive || e.button !== 0) return;
    const point = getPagePoint(e, e.currentTarget, layout.scale);
    // Tolerance is constant on screen regardless of zoom
    const tolerance = HIT_DETECTION_TOLERANCE / layout.scale;

    if (currentTool === 'edit') {
      e.preventDefault();
      openLineEditor(point, tolerance);
      return;
    }

    if (currentTool === 'select') {
      // Handles of the selected annotation take priority over whatever is under them
      const selected = visibleAnnotations.find((a) => a.id === selectedAnnotationId);
      const handle = findHandle(selected, point.x, point.y, tolerance);
      if (handle) {
        e.currentTarget.setPointerCapture(e.pointerId);
        moveRef.current = {
          id: selected.id, original: selected, handle: handle.id, start: point,
          pointerId: e.pointerId, dx: 0, dy: 0, moved: false,
        };
        return;
      }

      let hit = null;
      for (let i = visibleAnnotations.length - 1; i >= 0 && !hit; i--) {
        if (isPointInAnnotation(point.x, point.y, visibleAnnotations[i], tolerance)) {
          hit = visibleAnnotations[i];
        }
      }
      onAnnotationSelect?.(hit ? hit.id : null);

      // Pressing on a movable annotation may become a drag; a plain click just selects it
      if (hit && isMovable(hit)) {
        e.currentTarget.setPointerCapture(e.pointerId);
        moveRef.current = {
          id: hit.id, original: hit, start: point, pointerId: e.pointerId, dx: 0, dy: 0, moved: false,
        };
      }
      return;
    }

    if (currentTool === 'text') {
      e.preventDefault();
      setTextInput({ x: point.x, y: point.y, text: '' });
      return;
    }

    // Capture so the stroke keeps tracking (and ends cleanly) even if the
    // pointer leaves the canvas.
    e.currentTarget.setPointerCapture(e.pointerId);
    draftRef.current = {
      tool: currentTool,
      start: point,
      current: point,
      path: [point],
      style: currentStyle,
      pointerId: e.pointerId,
    };
    scheduleDraft();
  };

  const handlePointerMove = (e) => {
    const move = moveRef.current;
    if (move) {
      if (e.pointerId !== move.pointerId) return;
      const point = getPagePoint(e, e.currentTarget, layout.scale);
      const dx = point.x - move.start.x;
      const dy = point.y - move.start.y;
      if (!move.moved) {
        // Still a click until the pointer has really travelled (measured on screen, so
        // the threshold does not change with zoom)
        if (Math.hypot(dx, dy) * layout.scale < DRAG_START_DISTANCE) return;
        move.moved = true;
        setDraggingId(move.id);
      }
      move.dx = dx;
      move.dy = dy;
      scheduleDraft();
      return;
    }

    const draft = draftRef.current;

    if (!draft && currentTool === 'edit' && isInteractive) {
      const point = getPagePoint(e, e.currentTarget, layout.scale);
      const line = editor ? null : findLineAt(lines, point.x, point.y);
      if (line?.id !== hoverRef.current?.id) {
        hoverRef.current = line;
        scheduleDraft();
      }
      return;
    }

    if (!draft || e.pointerId !== draft.pointerId) return;

    // Coalesced events recover the points the browser batched between frames,
    // so fast pen/finger strokes stay smooth.
    const events = e.nativeEvent.getCoalescedEvents?.();
    const samples = events && events.length ? events : [e.nativeEvent];

    for (const sample of samples) {
      const point = getPagePoint(sample, e.currentTarget, layout.scale);
      draft.current = point;
      if (draft.tool === 'draw') {
        const last = draft.path[draft.path.length - 1];
        const minDistance = FREEHAND.MIN_POINT_DISTANCE / layout.scale;
        if (calculateDistance(last.x, last.y, point.x, point.y) >= minDistance) {
          draft.path.push(point);
        }
      }
    }
    scheduleDraft();
  };

  // End of a move gesture. Returns true if this pointer was moving something.
  const finishMove = (e, commit) => {
    const move = moveRef.current;
    if (!move || e.pointerId !== move.pointerId) return false;
    moveRef.current = null;
    setDraggingId(null);
    if (draftCanvasRef.current && layout) {
      renderDraft(draftCanvasRef.current, null, layout.outputScale);
    }
    if (commit && move.moved) {
      const end = getPagePoint(e, e.currentTarget, layout.scale);
      const dx = end.x - move.start.x;
      const dy = end.y - move.start.y;
      if (move.handle) {
        const patch = resizePatch(move.original, move.handle, dx, dy);
        if (patch) onAnnotationResize?.(move.id, patch);
      } else {
        onAnnotationMove?.(move.id, dx, dy);
      }
    }
    return true;
  };

  // Escape abandons a drag in progress: the annotation stays where it was
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || !moveRef.current) return;
      moveRef.current = null;
      setDraggingId(null);
      if (draftCanvasRef.current && layout) renderDraft(draftCanvasRef.current, null, layout.outputScale);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [layout]);

  const finishDraft = (e, commit) => {
    const draft = draftRef.current;
    if (!draft || e.pointerId !== draft.pointerId) return;
    draftRef.current = null;

    if (draftCanvasRef.current && layout) {
      renderDraft(draftCanvasRef.current, null, layout.outputScale);
    }
    if (!commit) return;

    const end = getPagePoint(e, e.currentTarget, layout.scale);
    const data = buildAnnotation(draft.tool, draft.start, end, draft.path, draft.style);
    if (data) onAnnotationCreate?.(data);
  };

  // ---- Text annotation -----------------------------------------------------
  const handleTextSubmit = () => {
    if (textInput) {
      const data = buildTextAnnotation(textInput.x, textInput.y, textInput.text, currentStyle);
      if (data) onAnnotationCreate?.(data);
    }
    setTextInput(null);
  };

  const handleTextCancel = () => setTextInput(null);

  // ---- File upload (click or drag & drop) ---------------------------------
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) onFileUpload(file);
    e.target.value = ''; // allow re-selecting the same file
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) onFileUpload(file);
  };

  const cursor = TOOLS.find((t) => t.id === currentTool)?.cursor ?? 'default';
  const showSpinner = isLoading || (pdfDoc && !layout);

  return (
    <main
      className="flex-1 bg-gray-900 overflow-auto relative flex p-8"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {showSpinner && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900/80 z-50">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {!pdfDoc && !isLoading && (
        <div
          className="m-auto text-center p-12 border-2 border-dashed border-gray-700 rounded-2xl hover:border-gray-500 transition-colors bg-gray-800/50 cursor-pointer"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="w-16 h-16 mx-auto mb-4 text-gray-500" />
          <h3 className="text-xl font-medium text-gray-300 mb-2">Drop your PDF here</h3>
          <p className="text-gray-500 mb-6">or click to browse files</p>
          <button className="px-6 py-2 bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors">
            Select File
          </button>
          <button
            className="block mx-auto mt-3 text-sm text-blue-400 hover:text-blue-300 underline"
            onClick={async (e) => {
              e.stopPropagation(); // the surrounding box opens the file picker
              try {
                onFileUpload(await createSampleFile());
              } catch (err) {
                onError(`Could not create the sample: ${err.message}`);
              }
            }}
          >
            Try a sample PDF
          </button>
          <p className="mt-6 text-xs text-gray-500">Your file stays on your device. Nothing is uploaded.</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      )}

      {pdfDoc && (
        // m-auto (not justify-center) so a page wider than the viewport stays
        // fully scrollable instead of having its left edge clipped.
        <div
          className="relative shrink-0 m-auto shadow-2xl"
          style={layout ? { width: layout.cssWidth, height: layout.cssHeight } : { width: 0, height: 0 }}
        >
          <canvas ref={pdfCanvasRef} className="absolute inset-0 w-full h-full bg-white" />
          <canvas ref={annoCanvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
          <canvas
            ref={draftCanvasRef}
            className="absolute inset-0 w-full h-full touch-none"
            style={{ cursor: !isInteractive ? 'progress' : draggingId != null ? 'grabbing' : cursor }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishMove(e, true) || finishDraft(e, true)}
            onPointerCancel={(e) => finishMove(e, false) || finishDraft(e, false)}
            onPointerLeave={() => {
              if (hoverRef.current) {
                hoverRef.current = null;
                scheduleDraft();
              }
            }}
          />

          {editor && layout && (
            <TextInput
              x={editor.spec.x ?? editor.spec.x0}
              y={editor.spec.baseline}
              scale={layout.scale}
              text={editor.text}
              color={editor.sample.color}
              background={editor.sample.bg}
              fontSize={editor.spec.fontSize}
              fontFamily={FONT_FAMILIES[editor.spec.family]}
              bold={editor.spec.bold}
              italic={editor.spec.italic}
              minWidth={(editor.spec.x1 - editor.spec.x0 + 4) * layout.scale}
              selectOnFocus
              onChange={(text) => setEditor((prev) => (prev ? { ...prev, text } : prev))}
              onSubmit={handleEditSubmit}
              onCancel={handleEditCancel}
            />
          )}

          {textInput && layout && (
            <TextInput
              x={textInput.x}
              y={textInput.y}
              scale={layout.scale}
              text={textInput.text}
              color={currentStyle.color}
              fontSize={currentStyle.fontSize}
              onChange={(text) => setTextInput((prev) => (prev ? { ...prev, text } : prev))}
              onSubmit={handleTextSubmit}
              onCancel={handleTextCancel}
            />
          )}
        </div>
      )}
    </main>
  );
};

export default Canvas;
