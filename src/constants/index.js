import {
  MousePointer, Type, Pen, Highlighter, Square,
  Circle, ArrowRight, TextCursorInput
} from 'lucide-react';

export const TOOLS = [
  { id: 'select', icon: MousePointer, label: 'Select', cursor: 'default' },
  { id: 'text', icon: Type, label: 'Text', cursor: 'text' },
  { id: 'edit', icon: TextCursorInput, label: 'Edit text', cursor: 'text' },
  { id: 'draw', icon: Pen, label: 'Draw', cursor: 'crosshair' },
  { id: 'highlight', icon: Highlighter, label: 'Highlight', cursor: 'crosshair' },
  { id: 'rectangle', icon: Square, label: 'Rectangle', cursor: 'crosshair' },
  { id: 'circle', icon: Circle, label: 'Circle', cursor: 'crosshair' },
  { id: 'arrow', icon: ArrowRight, label: 'Arrow', cursor: 'crosshair' },
];

export const DEFAULT_COLORS = [
  '#000000', // Black
  '#ef4444', // Red
  '#22c55e', // Green
  '#3b82f6', // Blue
  '#eab308', // Yellow
];

export const SCALE_LIMITS = {
  MIN: 0.5,
  MAX: 3.0,
  STEP: 0.1,
};

export const STROKE_WIDTH_LIMITS = {
  MIN: 1,
  MAX: 20,
  DEFAULT: 3,
};

export const FONT_SIZE_LIMITS = {
  MIN: 8,
  MAX: 48,
  DEFAULT: 16,
};

export const OPACITY_LIMITS = {
  MIN: 10,
  MAX: 100,
  DEFAULT: 100,
};

// --- Rendering -------------------------------------------------------------

/** Cap on the device pixel ratio used for the on-screen PDF canvas. */
export const MAX_PIXEL_RATIO = 2;

/** Cap on canvas area (pixels). Prevents huge allocations at high zoom / DPR. */
export const MAX_CANVAS_PIXELS = 16_000_000;

/** Zoom factor used when exporting a page as a PNG. */
export const EXPORT_IMAGE_ZOOM = 2;

export const FONT_FAMILY = 'Arial, Helvetica, sans-serif';

/** CSS stacks for the three font families used when re-typing edited text. */
export const FONT_FAMILIES = {
  sans: 'Helvetica, Arial, sans-serif',
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace',
};

// --- Annotation behaviour --------------------------------------------------

/** Click tolerance for selecting annotations, in *screen* pixels. */
export const HIT_DETECTION_TOLERANCE = 10;

export const ARROW_HEAD_LENGTH = 15;

export const HIGHLIGHT_HEIGHT_MULTIPLIER = 4;
export const HIGHLIGHT_ALPHA = 0.3;

/** Drags shorter than this (page units) are treated as accidental clicks. */
export const MIN_SHAPE_SIZE = 3;

/** On-screen distance (px) the pointer must travel before a click becomes a drag-to-move. */
export const DRAG_START_DISTANCE = 4;

/** Arrow-key nudge of the selected annotation, in page units (Shift = large). */
export const NUDGE_STEP = 1;
export const NUDGE_STEP_LARGE = 10;

export const FREEHAND = {
  /** Minimum on-screen distance (px) between recorded points. */
  MIN_POINT_DISTANCE: 1.5,
  /** Ramer-Douglas-Peucker tolerance (page units) applied when a stroke ends. */
  SIMPLIFY_EPSILON: 0.6,
};

export const HISTORY_LIMIT = 100;

// --- Text editing & OCR ------------------------------------------------------

/** Resolution pages are rendered at before OCR (Tesseract works best near 300 dpi). */
export const OCR_DPI = 300;

/** Words below this confidence (0-100) are flagged as uncertain. */
export const OCR_LOW_CONFIDENCE = 70;

/**
 * Languages offered for OCR. To add one: `npm i @tesseract.js-data/<code>` and add
 * the code to LANGUAGES in scripts/copy-ocr-assets.mjs.
 */
export const OCR_LANGUAGES = [{ code: 'eng', label: 'English' }];

/** A page with fewer text characters than this is treated as a scan. */
export const SCANNED_PAGE_MIN_CHARS = 3;

/** Background is "flat" (safe to paint over) if its luminance std-dev is below this. */
export const FLAT_BACKGROUND_STDDEV = 14;
