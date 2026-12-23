# PDF Editor

Edit, annotate and OCR PDFs entirely in the browser. No server, no uploads.

**[Live demo](https://recurringnoob.github.io/PDF-Editor/)** (click “Try a sample PDF”)

## Engineering highlights

- **Real text removal:** edited lines are deleted from the PDF content with MuPDF (WASM), not hidden under a white box.
- **Vector export:** annotations are written as vector graphics and real text, respecting page rotation and crop boxes. Pages are never flattened to images.
- **Private OCR:** Tesseract.js runs in a Web Worker with self-hosted assets and adds a searchable text layer.
- **Predictable state:** one pure reducer drives annotations, selection and undo/redo.
- **Tested:** Vitest tests, several of which run the real pdf.js, pdf-lib and MuPDF, checked in CI on Node 20 and 22.

**Stack:** React 19, Vite, Tailwind CSS, pdf.js, pdf-lib, MuPDF.js, Tesseract.js

## Features

- 📄 **PDF Viewing**: Load and navigate through PDF documents
- ✏️ **Annotations**: Draw, highlight, add text, shapes, and arrows
- 🎨 **Customization**: Adjust colors, stroke width, font size, and opacity
- ↩️ **Undo/Redo**: Full history management
- 💾 **Export**: Download as PNG images or annotated PDFs
- 🎯 **Selection**: Select, move (drag, or arrow keys), restyle and delete annotations
- 📝 **Edit existing text**: click a line of text, retype it, and the original is *removed* from the PDF (not just covered)
- 🔍 **OCR for scanned pages**: recognizes text in the browser (Tesseract.js) so scans become searchable and editable; exported PDFs get an invisible text layer
- ⌨️ **Keyboard Shortcuts**: Delete, Undo (Ctrl+Z), Redo (Ctrl+Y), arrow-key nudging

## Architecture

This project follows a modular architecture with clear separation of concerns:

```
src/
├── components/          # React components
│   ├── layout/         # Header, Toolbar, PropertiesPanel
│   ├── canvas/         # Canvas, TextInput
│   └── ui/             # ColorPicker, Slider, PageNavigator
├── hooks/              # Custom React hooks
│   ├── usePDF.js           # Document, page and zoom state
│   ├── useAnnotations.js   # Annotations, selection and undo/redo (wraps the reducer)
│   ├── useStyleEditing.js  # Style controls: defaults for new shapes, or the selected annotation
│   ├── useKeyboardShortcuts.js # Delete, undo/redo, arrow-key nudging
│   ├── useOCR.js           # OCR state, progress and results per page
│   └── usePageLines.js     # Editable text lines of the current page (native or OCR)
├── utils/              # Utility functions
│   ├── annotationsReducer.js # Pure reducer: annotations + selection + history in one state
│   ├── annotationStyle.js    # Which style controls apply to which annotation, and the patch each makes
│   ├── annotationMove.js     # Which annotations can move, and how each type moves
│   ├── geometry.js         # Hit testing, path simplification, arrow geometry
│   ├── annotations.js      # Builds annotation objects from gestures
│   ├── pdf.js              # Loading + cancellable off-screen page rendering
│   ├── rendering.js        # Canvas drawing of annotations
│   ├── export.js           # PDF export (text edits, annotations, OCR layer) and PNG export
│   ├── textLines.js        # Finds editable lines of text via pdf.js
│   ├── ocr.js              # Tesseract.js wrapper (lazy worker, local assets)
│   ├── redact.js           # Removes original text with MuPDF.js (lazy; AGPL, see below)
│   └── sampling.js         # Reads paper/ink colour from the rendered page
├── constants/          # Configuration and constants
└── App.jsx             # Main application component
```

## Module Descriptions

### Components

#### Layout Components
- **Header**: Top navigation bar with zoom controls and export buttons
- **Toolbar**: Left sidebar with tool selection and undo/redo buttons
- **PropertiesPanel**: Right sidebar with style controls and page navigation

#### Canvas Components
- **Canvas**: Main drawing area that handles PDF rendering and user interactions
- **TextInput**: Inline text input for text annotations

#### UI Components
- **ColorPicker**: Color selection with presets and custom color picker
- **Slider**: Reusable range input component
- **PageNavigator**: PDF page navigation controls

### Custom Hooks

- **usePDF**: Manages the loaded document, current page and zoom
- **useStyleEditing**: The colour/stroke/font/opacity controls. With nothing selected they set the style for new annotations; with an annotation selected they edit it instead (showing its values and hiding controls that don't apply to its type). A slider drag is a single undo step.
- **useAnnotations**: Annotations, selection and undo/redo, backed by one pure reducer (`utils/annotationsReducer.js`). Every change records its own history entry, so there is no separate "save state" step to forget; undo/redo clear the selection, and typing an edited line back to its original text removes the edit.

### Utilities

- **geometry.js**: Hit detection, freehand path simplification, arrow geometry
- **annotations.js**: One builder used for both the live preview and the committed shape
- **pdf.js**: PDF loading and cancellable, double-buffered page rendering
- **rendering.js**: Canvas rendering for annotations and previews
- **export.js**: Annotated-PDF export (all pages, native vector graphics) and PNG export

### Constants

Centralized configuration for:
- Tool definitions
- Color palettes
- Scale/size limits
- Rendering limits (max pixel ratio / canvas size) and annotation behaviour

## How it works

- **Three stacked canvases**: the PDF page (re-rendered only when the page or zoom changes),
  the committed annotations, and a draft layer for the shape currently being dragged
  (redrawn once per animation frame). Annotating never re-renders the PDF.
- **Page units**: annotations are stored in CSS pixels at 100% zoom, independent of zoom level
  and device pixel ratio. Zoom and HiDPI scaling are applied only when drawing.
- **Export**: the original PDF is loaded with [pdf-lib](https://pdf-lib.js.org/) and annotations
  are drawn onto every page as vector graphics and real text, so the original content stays
  selectable and file size barely changes. pdf.js's page-viewport matrix is inverted and
  installed as the content matrix, so page rotation and crop boxes are handled automatically.
- **pdf.js** is bundled via the `pdfjs-dist` dependency (no CDN scripts).

### Editing text

The **Edit text** tool works on one line at a time:

1. Hover shows which lines are editable; click one and retype it.
2. An edit is stored like an annotation, so undo/redo and delete work (deleting an edit restores the original text).
3. On export, the original line is **removed from the PDF content** with MuPDF.js, and the new text is written with pdf-lib at the original baseline. Replacement text uses the built-in Helvetica / Times / Courier (bold/italic detected), not the PDF's own font, whose embedded subset can't type new letters.

### OCR

Pages with no selectable text show a banner offering OCR. Recognition runs in a Web Worker; the worker, WASM core and English language data are copied into `public/ocr` from `node_modules` by `scripts/copy-ocr-assets.mjs` (on install, dev and build), so no CDN is used. Recognized lines can be edited with the same tool, and exports include an invisible text layer so the scan becomes searchable.

To add a language: `npm i @tesseract.js-data/<code>`, add the code to `LANGUAGES` in `scripts/copy-ocr-assets.mjs` and to `OCR_LANGUAGES` in `src/constants/index.js`.

### License

PDF Editor is released under the **GNU Affero General Public License v3.0 or later** (see [LICENSE](LICENSE)).

This is required by [MuPDF.js](https://github.com/ArtifexSoftware/mupdf.js), which `src/utils/redact.js` loads lazily to remove the original text of edited lines. MuPDF.js is dual-licensed AGPL / commercial, so the app as a whole must be AGPL unless you either buy a commercial MuPDF licence or replace `redact.js` with another engine. If you run a modified version as a network service, the AGPL requires you to offer its source to your users. The other dependencies (React, pdf.js, pdf-lib, Tesseract.js) are permissively licensed.

### Known limitations

- Rectangles, highlights, circles and arrows can be resized (text and freehand strokes cannot), and text edits can't be moved at all (each is tied to the line of original text it replaced).

- Text editing is per line: no paragraph reflow, and rotated, skewed, mirrored or upside-down text isn't editable yet (it is left alone, and the app says why). Images can't be edited.
- Replacement text uses a similar built-in font, so it can differ slightly from the original typeface.
- On scans, edits paint over the old text with the sampled paper colour, which is invisible on plain backgrounds but can show on textured ones.
- OCR quality depends on scan quality (aim for 300 dpi) and language; handwriting is not supported. Review recognized text before relying on it.
- The MuPDF WASM (~10 MB) loads only the first time a PDF with edited text is exported; Tesseract's runtime loads on first OCR.
- Exported text falls back to an embedded DejaVu Sans for characters the built-in fonts lack (such as Cyrillic, Greek and ₹). The fallback is always regular sans. Scripts it does not cover, such as Devanagari and Chinese, are replaced with `?` with a warning.
  characters are replaced with `?` and the app shows a warning. Embedding a Unicode font
  (via `@pdf-lib/fontkit`) would lift this.
- Password-protected PDFs are not supported.
- `pdfjs-dist` v5 requires a recent browser.

## Installation

```bash
npm install
```

## Development

```bash
npm run dev
```

## Build

```bash
npm run build
```

## Testing

```bash
npm test            # run the suite once (this is what CI runs)
npm run test:watch  # re-run on change
npm run lint
```

Tests live in `tests/` and run in Node with [Vitest](https://vitest.dev):

- `annotationsReducer`, `useAnnotations`: the history/selection state machine (including merging a slider drag into one undo step), and the React hook around it (run in jsdom).
- `annotationMove`, `useKeyboardShortcuts`, `Canvas.move`: how each annotation type moves; the shortcut hook; and the real `Canvas` component driven by synthetic pointer events (PDF rendering mocked) to check click-vs-drag, zoom, cancel, and the live preview.
- `annotationStyle`, `useStyleEditing`: which controls apply to which annotation, and restyling a selection end to end with the real hooks.
- `geometry`, `annotations`: hit testing, path simplification, how drags become shapes.
- `textLines`: grouping pdf.js text runs into editable lines (pdf.js is stubbed, as it needs a browser).
- `rotation`: the real pdf.js (its Node build) and the real MuPDF together on pages rotated 0/90/180/270, for text that appears upright and text that doesn't.
- `export`: builds real PDFs with pdf-lib and inspects the written content stream (transforms, vector shapes, text, the invisible OCR layer, cover rules).
- `redact`: runs the real MuPDF WASM to prove the editor's coordinates find and remove exactly the intended text, including on pages with an offset CropBox.

CI (`.github/workflows/ci.yml`) runs lint, tests and the production build on Node 20 and 22 for every push to `main` and every pull request.

## Usage

### Basic Workflow

(Editing text: choose **Edit text**, click a line, type, press Enter. Scanned pages: use the banner or the **Scanned pages (OCR)** panel first.)

1. **Upload PDF**: Click or drag-and-drop a PDF file
2. **Select Tool**: Choose from select, text, draw, highlight, rectangle, circle, or arrow. With the Select tool, click an annotation to select it and drag to move it
3. **Customize Style**: Adjust color, stroke width, font size, and opacity in the properties panel. Select an annotation first to restyle it instead of changing the defaults for new ones
4. **Draw/Annotate**: Use the selected tool on the PDF canvas
5. **Export**: Download as image or PDF with annotations

### Keyboard Shortcuts

- `Delete/Backspace`: Delete selected annotation
- `Ctrl+Z`: Undo last action
- `Ctrl+Y` (or `Ctrl+Shift+Z`): Redo last undone action
- `Arrow keys`: Nudge the selected annotation by 1 unit (`Shift`: 10). Holding a key is a single undo step
- `Esc`: Abandon a drag in progress (the annotation stays where it was)
