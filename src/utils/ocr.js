import { createWorker } from 'tesseract.js';
import { OCR_DPI } from '../constants';
import { measureTextWidth } from './geometry';
import { startPageRender } from './pdf';

/**
 * OCR via Tesseract.js (WebAssembly, runs in a Web Worker so the UI stays
 * responsive). The worker, WASM core and language data are served from
 * /ocr (copied from node_modules by scripts/copy-ocr-assets.mjs): no CDN needed.
 */

const asset = (path) => new URL(`${import.meta.env.BASE_URL}ocr/${path}`, window.location.href).href;

let workerPromise = null;
let workerLang = null;
let onProgress = null;

const getWorker = async (lang) => {
  if (workerPromise && workerLang === lang) return workerPromise;
  if (workerPromise) (await workerPromise.catch(() => null))?.terminate();

  workerLang = lang;
  workerPromise = createWorker(lang, 1, {
    workerPath: asset('worker.min.js'),
    corePath: asset('core'),
    langPath: asset('lang'),
    logger: (m) => onProgress?.(m),
  }).catch((err) => {
    workerPromise = null;
    throw err;
  });
  return workerPromise;
};

/** Release the OCR worker (and its ~100 MB of WASM memory). */
export const disposeOcr = async () => {
  const pending = workerPromise;
  workerPromise = null;
  (await pending?.catch(() => null))?.terminate();
};

/**
 * Recognize one page.
 * @returns {Promise<{lines: Array}>} lines in the shared editable-line shape
 *          (see textLines.js), each with `words` for the invisible text layer.
 */
export const recognizePage = async (pdfDoc, pageNumber, { lang = 'eng', onFraction } = {}) => {
  const { promise } = startPageRender(pdfDoc, pageNumber, { zoom: OCR_DPI / 72, pixelRatio: 1 });
  const { canvas, outputScale } = await promise;

  const worker = await getWorker(lang);
  onProgress = (m) => {
    if (m.status === 'recognizing text') onFraction?.(m.progress);
  };

  try {
    // Structured output ("blocks") is off by default in Tesseract.js v6+
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    const k = 1 / outputScale; // image pixels -> page units
    const lines = [];

    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const l of paragraph.lines ?? []) {
          const words = (l.words ?? [])
            .filter((w) => w.text && w.text.trim())
            .map((w) => ({
              text: w.text,
              x0: w.bbox.x0 * k,
              y0: w.bbox.y0 * k,
              x1: w.bbox.x1 * k,
              y1: w.bbox.y1 * k,
              confidence: w.confidence,
            }));
          const text = l.text.replace(/\s+/g, ' ').trim();
          if (!words.length || !text) continue;

          const [x0, y0, x1, y1] = [l.bbox.x0 * k, l.bbox.y0 * k, l.bbox.x1 * k, l.bbox.y1 * k];
          const height = y1 - y0;
          // Size the replacement font so the same text would span the same width;
          // clamped against the box height in case the font is not Helvetica-like.
          const byWidth = (x1 - x0) / measureTextWidth(text, 1);
          const fontSize = Math.min(Math.max(byWidth, height * 0.6), height * 1.4);

          lines.push({
            id: `o${pageNumber}-${lines.length}`,
            source: 'ocr',
            text,
            x0,
            x1,
            baseline: y1 - height * 0.2,
            fontSize,
            family: 'sans',
            bold: false,
            italic: false,
            coverTop: y0 - 1,
            coverBottom: y1 + 1,
            words,
            confidence: words.reduce((s, w) => s + w.confidence, 0) / words.length,
          });
        }
      }
    }
    return { lines };
  } finally {
    onProgress = null;
    canvas.width = 0; // free the page bitmap
  }
};
