# PDF Editor Pro — Project Context

## Overview
A React + Vite browser-based PDF editor that lets users load, annotate, and export PDF pages. Annotations live on a transparent HTML canvas overlay rendered on top of a PDF.js canvas, and can be exported as PNG or single-page PDF (via jsPDF).

---

## Tech Stack
| Layer | Library / Tool |
|---|---|
| Framework | React 18 (JSX, hooks) |
| Build | Vite |
| Styling | Tailwind CSS |
| PDF Rendering | PDF.js 3.11 (CDN) |
| PDF Export | jsPDF 2.5 (CDN) |
| Icons | lucide-react |

---

## File Structure
```
src/
├── App.jsx                      # Root component, wires all hooks + handlers
├── main.jsx                     # ReactDOM entry
├── index.css                    # Global styles
│
├── components/
│   ├── layout/
│   │   ├── Header.jsx           # Zoom controls + download buttons
│   │   ├── Toolbar.jsx          # Left sidebar tool selector + undo/redo
│   │   └── PropertiesPanel.jsx  # Right sidebar: color, stroke, font, opacity
│   ├── canvas/
│   │   ├── Canvas.jsx           # Dual-canvas PDF + annotation surface
│   │   └── TextInput.jsx        # Floating <input> for text annotations
│   └── ui/
│       ├── ColorPicker.jsx      # Preset swatches + native color input
│       ├── Slider.jsx           # Range slider with label + value display
│       └── PageNavigator.jsx    # Prev / Next / current page display
│
├── hooks/
│   ├── usePDF.js                # PDF loading, page rendering, zoom, pagination
│   ├── useAnnotations.js        # Annotation CRUD, page filtering, factory methods
│   ├── useHistory.js            # Undo/redo stack (max 50 states)
│   └── useCanvasInteraction.js  # Canvas ref registry + hit-detection delegation
│
├── utils/
│   ├── geometry.js              # Coordinate conversion, hit detection, drawArrow
│   ├── rendering.js             # renderAnnotations, drawPreview (all shapes)
│   └── pdf.js                   # Script loader, PDF load/render, merge layers, export
│
└── constants/
    └── index.js                 # TOOLS, DEFAULT_COLORS, limits, CDN URLs
```

---

## Data Flow
```
App.jsx (orchestrator)
 ├─ usePDF()           → pdfDoc, currentPage, scale, renderPage, zoom, paginate
 ├─ useAnnotations()   → annotations[], selectedId, CRUD + factory methods
 ├─ useHistory()       → undo/redo stacks, saveState
 └─ useCanvasInteraction() → canvas refs, findAnnotationAtPoint
        │
        ▼
   Canvas.jsx          → mouse events → onAnnotationSelect / onAnnotationCreate
        │
        ▼
   rendering.js        → renderAnnotations(ctx, annotations)
   geometry.js         → isPointInAnnotation, getCanvasCoordinates
```

---

## Annotation Types & Data Shapes
| Type | Key Fields |
|---|---|
| `draw` | `path: [{x,y}]`, color, strokeWidth, opacity |
| `rectangle` | `x, y, width, height`, color, strokeWidth, opacity |
| `circle` | `x, y, radius`, color, strokeWidth, opacity |
| `arrow` | `startX, startY, endX, endY`, path (for hit detection), color, strokeWidth |
| `highlight` | `x, y, width, height` (height = strokeWidth × 4), color, opacity 0.3 |
| `text` | `x, y, text, fontSize`, color, opacity |

All annotations carry: `id` (Date.now + random), `page` (int), `type` (string).

---

## Key Bugs & Limitations (Current)

### 1. PDF Export Saves Only a Single Page
`downloadAsPDF` merges the current canvas snapshot into a one-page jsPDF document. Multi-page export is not implemented.

### 2. Annotations Are Not Burned Into the Exported PDF Correctly
The overlay canvas is merged with `ctx.drawImage`, which works for PNG export but does not embed annotations as real PDF vector objects — they are rasterized at screen resolution.

### 3. Scale Mismatch on Overlay Canvas
The overlay canvas is sized from `onRenderPage` dimensions, but mouse coordinates use `getBoundingClientRect` scaling. At zoom levels ≠ 1.0 or on high-DPI screens, annotation placement drifts from cursor position.

### 4. No Touch / Mobile Support
All interaction is wired to `onMouseDown / onMouseMove / onMouseUp`. Touch events are absent.

### 5. Highlight Tool Height is Fixed
Highlight height = `strokeWidth * HIGHLIGHT_HEIGHT_MULTIPLIER (4)` — it cannot be resized to match actual text lines.

### 6. Text Annotation Hit Detection is Approximate
Width is estimated as `text.length * (fontSize * 0.6)` — not measured via `ctx.measureText`.

### 7. No Drag-to-Move Annotations
Once placed, annotations cannot be repositioned; only deleted.

### 8. No Eraser Tool
Freehand paths can only be deleted as whole objects; partial erasure is not possible.

### 9. `renderAnnotations` Receives Pre-filtered Annotations but Still Filters by `currentPage`
The Canvas receives `getCurrentPageAnnotations()` (already filtered) but `rendering.js` filters again on `ann.page === currentPage`. This is harmless but the second filter always passes `currentPage=1` implicitly since the rendering util treats the second arg as the page number to match.

### 10. History Saves Entire Annotation Array by Reference Risk
`saveState(annotations)` pushes the current array reference (or a shallow copy depending on JS engine). Mutations to annotation objects could corrupt history. Should use `JSON.parse(JSON.stringify(annotations))` or structuredClone.

---

## Improvement Roadmap

### Priority 1 — Correctness
- [ ] Fix DPI/scale mismatch: multiply canvas coordinates by `window.devicePixelRatio` and account for zoom scale
- [ ] Deep-clone annotation state in `saveState` to prevent history corruption
- [ ] Fix `renderAnnotations` redundant page filter (pass 1 or remove)
- [ ] Use `ctx.measureText` for text hit detection

### Priority 2 — PDF Export Quality
- [ ] Rasterize at 2× or 3× resolution before export (set canvas size to `viewport.width * pixelRatio`)
- [ ] Implement full multi-page PDF export: iterate all pages, render each, call `pdf.addPage()`
- [ ] Offer resolution selector (72 / 150 / 300 dpi) in the export dialog

### Priority 3 — Annotation Tools
- [ ] Add drag-to-move in select mode (mousedown on annotation → drag → mouseup)
- [ ] Add resize handles for rectangle, circle, highlight, image
- [ ] Add eraser tool (remove path segments within radius)
- [ ] Fix highlight to drag a resizable box instead of using strokeWidth for height
- [ ] Add image/stamp annotation (paste from clipboard or file upload)

### Priority 4 — UI / UX Polish
- [ ] Add keyboard shortcut cheat-sheet overlay (press `?`)
- [ ] Show tool cursor icon that matches current tool
- [ ] Toast notifications for save/export success
- [ ] Animate annotation creation (subtle fade-in)
- [ ] Add zoom-to-fit button
- [ ] Thumbnail sidebar for multi-page navigation

### Priority 5 — Performance
- [ ] Debounce `handleMouseMove` annotation re-render
- [ ] Use `requestAnimationFrame` for preview drawing loop
- [ ] Lazy-load PDF pages (render only visible page + neighbors)
- [ ] Memoize `getCurrentPageAnnotations` result

### Priority 6 — Mobile / Accessibility
- [ ] Add `onTouchStart / onTouchMove / onTouchEnd` handlers mapped to mouse equivalents
- [ ] ARIA labels on all icon-only buttons
- [ ] Focus management for text annotation input
- [ ] High-contrast mode toggle

---

## Constants Reference
```js
SCALE_LIMITS      : { MIN: 0.5, MAX: 3.0, STEP: 0.1 }
STROKE_WIDTH_LIMITS: { MIN: 1, MAX: 20, DEFAULT: 3 }
FONT_SIZE_LIMITS  : { MIN: 8, MAX: 48, DEFAULT: 16 }
OPACITY_LIMITS    : { MIN: 10, MAX: 100, DEFAULT: 100 }
HIT_DETECTION_TOLERANCE: 10 (px)
ARROW_HEAD_LENGTH : 15 (px)
HIGHLIGHT_HEIGHT_MULTIPLIER: 4
PDF_JS_VERSION    : 3.11.174 (cdnjs)
JSPDF_VERSION     : 2.5.1 (cdnjs)
```

---

## How Export Works (Current)
1. `mergeCanvasLayers(pdfCanvas, overlayCanvas)` → draws both onto a temp canvas
2. `downloadAsImage` → `canvas.toDataURL('image/png')` → anchor click
3. `downloadAsPDF` → `new jsPDF(...)` → `pdf.addImage(jpeg, ...)` → `pdf.save()`

Annotations are **rasterized**, not vector. The exported PDF is effectively a JPEG image wrapped in a PDF container.

---

## Session Notes
- All annotation state lives in React (in-memory); there is no persistence layer
- PDF binary is read via `file.arrayBuffer()` and handed to PDF.js
- The overlay canvas `z-index: 10` sits above the PDF canvas and captures all pointer events
- Undo/redo max depth: 50 states