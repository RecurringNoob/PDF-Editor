import * as pdfjsLib from 'pdfjs-dist';
// Bundle the worker with Vite instead of loading a (mismatched) copy from a CDN.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { MAX_CANVAS_PIXELS, MAX_PIXEL_RATIO } from '../constants';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const isPdfFile = (file) =>
  file &&
  (file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf'));

/**
 * Load a PDF from a File object.
 */
export const loadPDFDocument = async (file) => {
  if (!isPdfFile(file)) {
    throw new Error('Invalid file type. Please upload a PDF file.');
  }

  const data = new Uint8Array(await file.arrayBuffer());

  try {
    return await pdfjsLib.getDocument({ data }).promise;
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new Error('This PDF is password-protected, which is not supported yet.');
    }
    if (error?.name === 'InvalidPDFException') {
      throw new Error('This file is not a valid PDF.');
    }
    throw new Error(`Failed to load PDF: ${error.message}`);
  }
};

/** Device pixel ratio to render at (capped: 3x phones gain little, cost 2.25x memory). */
export const getPixelRatio = () =>
  Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

/**
 * Canvas pixels per page unit, reduced if the canvas would otherwise exceed
 * MAX_CANVAS_PIXELS (browsers silently fail on very large canvases).
 */
export const computeOutputScale = (baseWidth, baseHeight, zoom, pixelRatio) => {
  const wanted = zoom * pixelRatio;
  const pixels = baseWidth * baseHeight * wanted * wanted;
  if (pixels <= MAX_CANVAS_PIXELS) return wanted;
  return Math.sqrt(MAX_CANVAS_PIXELS / (baseWidth * baseHeight));
};

const cancelledError = () =>
  Object.assign(new Error('Rendering cancelled'), { name: 'RenderingCancelledException' });

export const isCancelledError = (error) => error?.name === 'RenderingCancelledException';

/**
 * Start rendering a page into a fresh off-screen canvas. Returns a cancellable
 * handle. Rendering off-screen means a slow render never leaves the visible
 * canvas blank, and a cancelled render can never collide with the next one
 * ("Cannot use the same canvas during multiple render() operations").
 *
 * Resolves to { canvas, width, height, outputScale } where width/height are the
 * page size in page units (100% zoom).
 */
export const startPageRender = (pdfDoc, pageNumber, { zoom, pixelRatio }) => {
  let cancelled = false;
  let renderTask = null;

  const promise = (async () => {
    const page = await pdfDoc.getPage(pageNumber);
    if (cancelled) throw cancelledError();

    const base = page.getViewport({ scale: 1 });
    const outputScale = computeOutputScale(base.width, base.height, zoom, pixelRatio);
    const viewport = page.getViewport({ scale: outputScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    renderTask = page.render({ canvasContext: canvas.getContext('2d'), viewport });
    await renderTask.promise;
    if (cancelled) throw cancelledError();

    return { canvas, width: base.width, height: base.height, outputScale };
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      renderTask?.cancel();
    },
  };
};
