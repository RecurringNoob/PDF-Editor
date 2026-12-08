import React from 'react';
import { Settings, Trash2, ScanText } from 'lucide-react';
import { DEFAULT_COLORS } from '../../constants';
import ColorPicker from '../ui/ColorPicker';
import Slider from '../ui/Slider';
import PageNavigator from '../ui/PageNavigator';

const PropertiesPanel = ({
  // Display state
  showProperties,
  onToggleProperties,
  
  // Selection state
  hasSelection,
  onDeleteSelection,
  
  // Page navigation
  currentPage,
  totalPages,
  onPageChange,
  
  // Style properties
  selectedColor,
  onColorChange,
  strokeWidth,
  onStrokeWidthChange,
  fontSize,
  onFontSizeChange,
  opacity,
  onOpacityChange,
  // Which style controls apply to the current selection (all, when nothing is selected)
  styleControls = { color: true, strokeWidth: true, fontSize: true, opacity: true },

  // OCR (scanned pages)
  ocr,
}) => {
  return (
    <aside className="w-64 bg-gray-800 border-l border-gray-700 flex flex-col shrink-0 z-10">
      <div className="p-4 border-b border-gray-700 flex items-center justify-between">
        <h2 className="font-semibold">Properties</h2>
        <button onClick={onToggleProperties} aria-label="Toggle properties">
          <Settings className="w-4 h-4 text-gray-400 hover:text-white transition-colors" />
        </button>
      </div>

      {showProperties && (
        <div className="p-4 space-y-6 overflow-y-auto">
          
          {/* Selection Actions */}
          {hasSelection && (
            <div className="p-3 bg-blue-900/30 border border-blue-500/30 rounded-lg animate-in fade-in slide-in-from-top-2">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-medium text-blue-200">Selection Active</span>
                <button 
                  onClick={onDeleteSelection} 
                  className="text-red-400 hover:text-red-300 transition-colors"
                  aria-label="Delete selected annotation"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[10px] text-gray-400">
                Changes below apply to the selection. Press 'Delete' to remove it.
              </p>
            </div>
          )}

          {/* Page Navigation */}
          {totalPages > 0 && (
            <PageNavigator
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={onPageChange}
            />
          )}

          {/* OCR */}
          {ocr && totalPages > 0 && (
            <div className="space-y-2" data-testid="ocr-panel">
              <h3 className="flex items-center gap-1.5 text-xs font-medium text-gray-400 uppercase tracking-wide">
                <ScanText className="w-3.5 h-3.5" /> Scanned pages (OCR)
              </h3>

              {ocr.languages.length > 1 ? (
                <select
                  value={ocr.language}
                  onChange={(e) => ocr.onLanguageChange(e.target.value)}
                  disabled={ocr.isRunning}
                  aria-label="OCR language"
                  className="w-full bg-gray-700 text-sm rounded-md px-2 py-1.5 border border-gray-600"
                >
                  {ocr.languages.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-gray-500">Language: {ocr.languages[0].label}</p>
              )}

              {ocr.isRunning ? (
                <div className="space-y-2">
                  <div className="h-1.5 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all"
                      style={{ width: `${Math.round(((ocr.progress.index + ocr.progress.fraction) / ocr.progress.total) * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-gray-400" role="status">
                    Recognizing page {ocr.progress.page} ({ocr.progress.index + 1} of {ocr.progress.total})…
                  </p>
                  <button
                    onClick={ocr.onCancel}
                    className="w-full px-3 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 rounded-md transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={ocr.onRunPage}
                    className="px-2 py-1.5 text-xs bg-blue-600 hover:bg-blue-500 rounded-md transition-colors"
                  >
                    This page
                  </button>
                  <button
                    onClick={ocr.onRunAll}
                    className="px-2 py-1.5 text-xs bg-gray-700 hover:bg-gray-600 rounded-md transition-colors"
                  >
                    All pages
                  </button>
                </div>
              )}

              <p className="text-[10px] text-gray-500">
                {ocr.recognizedPages > 0
                  ? `Text recognized on ${ocr.recognizedPages} page${ocr.recognizedPages === 1 ? '' : 's'}. It is added to the exported PDF.`
                  : 'Makes scanned pages searchable and editable.'}
              </p>
            </div>
          )}

          {/* Color Picker */}
          {styleControls.color && (
            <ColorPicker
              selectedColor={selectedColor}
              onColorChange={onColorChange}
              presetColors={DEFAULT_COLORS}
            />
          )}

          {/* Style Sliders */}
          <div className="space-y-4">
            {styleControls.strokeWidth && (
              <Slider
                label="Stroke Width"
                value={strokeWidth}
                onChange={onStrokeWidthChange}
                min={1}
                max={20}
                unit="px"
              />
            )}

            {styleControls.fontSize && (
              <Slider
                label="Font Size"
                value={fontSize}
                onChange={onFontSizeChange}
                min={8}
                max={48}
                unit="px"
              />
            )}

            {styleControls.opacity && (
              <Slider
                label="Opacity"
                value={opacity}
                onChange={onOpacityChange}
                min={10}
                max={100}
                unit="%"
              />
            )}
          </div>

        </div>
      )}
    </aside>
  );
};

export default PropertiesPanel;