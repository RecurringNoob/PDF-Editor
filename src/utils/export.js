import { EXPORT_IMAGE_ZOOM, HIGHLIGHT_ALPHA } from '../constants';
import { getArrowHead } from './geometry';
import { drawAnnotations } from './rendering';
import { startPageRender } from './pdf';
import { removeTextLines } from './redact';

export const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

/** "report.pdf" + "annotated" -> "report-annotated.pdf" */
export const deriveFilename = (originalName, suffix, extension) => {
  const stem = (originalName || 'document').replace(/\.pdf$/i, '');
  return `${stem}-${suffix}.${extension}`;
};

// ---------------------------------------------------------------------------
// PNG export (current page)
// ---------------------------------------------------------------------------

/**
 * Export one page, annotations included, as a high-resolution PNG. The page is
 * re-rendered at EXPORT_IMAGE_ZOOM rather than copying the screen canvas, so the
 * result is sharp and doesn't contain UI artefacts such as the selection glow.
 */
export const exportPageAsImage = async ({ pdfDoc, pageNumber, annotations, filename }) => {
  const { promise } = startPageRender(pdfDoc, pageNumber, {
    zoom: EXPORT_IMAGE_ZOOM,
    pixelRatio: 1,
  });
  const { canvas, outputScale } = await promise;

  const ctx = canvas.getContext('2d');
  ctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);
  drawAnnotations(ctx, annotations.filter((a) => a.page === pageNumber));

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the image.');
  downloadBlob(blob, filename);
};

// ---------------------------------------------------------------------------
// PDF export (all pages, native vector graphics)
// ---------------------------------------------------------------------------

/** Invert a 2D affine matrix in PDF [a b c d e f] form. */
const invertMatrix = ([a, b, c, d, e, f]) => {
  const det = a * d - b * c;
  if (!det) throw new Error('Page has a degenerate transform.');
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
};

const num = (n) => n.toFixed(3);

/**
 * SVG path data for a polyline. The y values are negated on purpose: pdf-lib's
 * drawSvgPath flips the y axis (SVG is y-down, PDF is y-up), and we are already
 * drawing in a y-down frame, so the two flips cancel.
 */
const polylinePath = (segments) =>
  segments
    .map((segment) =>
      segment.map((p, i) => `${i === 0 ? 'M' : 'L'} ${num(p.x)} ${num(-p.y)}`).join(' ')
    )
    .join(' ');

// Built-in PDF fonts, indexed by (bold ? 1 : 0) + (italic ? 2 : 0)
const FONT_VARIANTS = {
  sans: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'],
  serif: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'],
  mono: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'],
};
const fontKey = ({ family = 'sans', bold = false, italic = false }) =>
  `${family}:${bold ? 1 : 0}${italic ? 1 : 0}`;

/**
 * Write edits, annotations and the OCR text layer into a copy of the PDF.
 *
 * Everything is positioned in "page units" (y-down viewport at 100% zoom). For
 * each page the inverse of pdf.js's viewport transform is installed as the
 * content matrix, so page rotation, crop boxes and non-zero origins are all
 * handled by that one matrix. Original page content is untouched.
 *
 * @param {Uint8Array} originalBytes
 * @param {Array} annotations
 * @param {(pageNumber:number)=>Promise<number[]>} getViewportTransform
 * @param {{ocrPages?: Object<number,{lines:Array}>, removedIds?: Set}} [options]
 *        ocrPages: OCR results to embed as an invisible text layer
 *        removedIds: text edits whose original text was already removed from the file
 */
export const buildAnnotatedPdf = async (
  originalBytes,
  annotations,
  getViewportTransform,
  { ocrPages = {}, removedIds = new Set(), loadUnicodeFont } = {}
) => {
  const {
    PDFDocument, StandardFonts, rgb, LineCapStyle, LineJoinStyle,
    pushGraphicsState, popGraphicsState, concatTransformationMatrix,
    setLineCap, setLineJoin, setTextRenderingMode, TextRenderingMode, setCharacterSqueeze,
  } = await import('pdf-lib');

  const doc = await PDFDocument.load(originalBytes, { updateMetadata: false });
  const pages = doc.getPages();
  const warnings = [];

  const hexToRgb = (hex) => {
    const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000', 16);
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };

  // --- fonts: built-in PDF fonts (no font files to ship). They cover Latin-1
  // only; anything else is replaced with "?" and reported.
  const fonts = new Map();
  const glyphSets = new Map();
  const ensureFont = async (spec) => {
    const key = fontKey(spec);
    if (fonts.has(key)) return;
    const index = (spec.bold ? 1 : 0) + (spec.italic ? 2 : 0);
    const font = await doc.embedFont(StandardFonts[FONT_VARIANTS[spec.family ?? 'sans'][index]]);
    fonts.set(key, font);
    glyphSets.set(key, new Set(font.getCharacterSet()));
  };
  let replacedGlyphs = 0;
  let unicode = null; // { font, set }, embedded only if some text needs it
  const covers = (set, text) => [...text].every((ch) => set.has(ch.codePointAt(0)));
  /** The font to draw `text` with, and the text with anything it lacks replaced. */
  const pick = (spec, text) => {
    let font = fonts.get(fontKey(spec));
    let set = glyphSets.get(fontKey(spec));
    if (unicode && !covers(set, text)) ({ font, set } = unicode);
    let out = '';
    for (const ch of text) {
      if (set.has(ch.codePointAt(0))) out += ch;
      else { out += '?'; replacedGlyphs++; }
    }
    return { font, text: out };
  };

  const needsFont = annotations.some((a) => a.type === 'text' || a.type === 'textedit');
  const hasOcr = Object.keys(ocrPages).length > 0;
  if (needsFont || hasOcr) await ensureFont({ family: 'sans' });
  for (const a of annotations) if (a.type === 'textedit') await ensureFont(a);

  const allText = [
    ...annotations.filter((a) => a.type === 'text' || a.type === 'textedit').map((a) => a.text),
    ...Object.values(ocrPages).flatMap((p) => p.lines.flatMap((l) => l.words.map((w) => w.text))),
  ].join('');
  if (loadUnicodeFont && allText && !covers(glyphSets.get(fontKey({ family: 'sans' })), allText)) {
    const { default: fontkit } = await import('@pdf-lib/fontkit');
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(await loadUnicodeFont(), { subset: true });
    unicode = { font, set: new Set(font.getCharacterSet()) };
  }

  /** Draw text whose baseline starts at (x, baseline) in the y-down page frame. */
  const drawTextAt = (page, spec, text, x, baseline, { color, opacity = 1, invisible = false, squeeze } = {}) => {
    const ops = [pushGraphicsState()];
    if (invisible) ops.push(setTextRenderingMode(TextRenderingMode.Invisible)); // searchable, not painted
    if (squeeze) ops.push(setCharacterSqueeze(squeeze));
    // Flip y locally so the text is upright inside our y-down frame.
    ops.push(concatTransformationMatrix(1, 0, 0, -1, x, baseline));
    page.pushOperators(...ops);
    const chosen = pick(spec, text);
    page.drawText(chosen.text, { x: 0, y: 0, size: spec.fontSize, font: chosen.font, color, opacity });
    page.pushOperators(popGraphicsState());
  };

  const drawOne = (page, ann) => {
    const color = ann.color && hexToRgb(ann.color);
    const opacity = ann.opacity / 100;
    const stroke = { borderColor: color, borderWidth: ann.strokeWidth, borderOpacity: opacity };

    switch (ann.type) {
      case 'rectangle':
        page.drawRectangle({ x: ann.x, y: ann.y, width: ann.width, height: ann.height, ...stroke });
        break;

      case 'highlight':
        page.drawRectangle({
          x: ann.x, y: ann.y, width: ann.width, height: ann.height,
          color, opacity: HIGHLIGHT_ALPHA * opacity, borderWidth: 0,
        });
        break;

      case 'circle':
        page.drawEllipse({ x: ann.x, y: ann.y, xScale: ann.radius, yScale: ann.radius, ...stroke });
        break;

      case 'draw':
        if (ann.path.length >= 2) {
          page.drawSvgPath(polylinePath([ann.path]), { x: 0, y: 0, ...stroke });
        }
        break;

      case 'arrow': {
        const from = { x: ann.startX, y: ann.startY };
        const to = { x: ann.endX, y: ann.endY };
        const [left, right] = getArrowHead(from, to, ann.strokeWidth);
        page.drawSvgPath(polylinePath([[from, to, left], [to, right]]), { x: 0, y: 0, ...stroke });
        break;
      }

      case 'text':
        drawTextAt(page, { family: 'sans', fontSize: ann.fontSize }, ann.text, ann.x, ann.y, { color, opacity });
        break;

      case 'textedit': {
        // The original text of native lines was already removed from the file. Paint a
        // cover only where that is needed: scans (the old text is part of the image),
        // lines that could not be located, or flat backgrounds where it is invisible.
        const needsCover =
          ann.source === 'ocr' || !removedIds.has(ann.id) || ann.flatBackground;
        if (needsCover) {
          page.drawRectangle({ ...ann.cover, color: hexToRgb(ann.bg), borderWidth: 0 });
        }
        if (ann.text) drawTextAt(page, ann, ann.text, ann.x, ann.baseline, { color });
        break;
      }

      default:
        break;
    }
  };

  /** Invisible, correctly-positioned words over a scanned page: makes it searchable. */
  const drawOcrLayer = (page, lines) => {
    const spec = { family: 'sans' };
    for (const line of lines) {
      for (const word of line.words) {
        const boxW = word.x1 - word.x0;
        const boxH = word.y1 - word.y0;
        const size = Math.max(4, boxH * 0.85);
        const before = replacedGlyphs; // drawTextAt counts them; don't count twice
        const { font, text } = pick(spec, word.text);
        replacedGlyphs = before;
        const natural = font.widthOfTextAtSize(text, size);
        if (!text || !natural || boxW <= 0) continue;
        drawTextAt(page, { ...spec, fontSize: size }, word.text, word.x0, word.y1 - boxH * 0.2, {
          invisible: true,
          squeeze: (boxW / natural) * 100, // stretch glyphs to the word's exact width
        });
      }
    }
  };

  const byPage = new Map();
  const bucket = (n) => {
    if (!byPage.has(n)) byPage.set(n, []);
    return byPage.get(n);
  };
  for (const ann of annotations) bucket(ann.page).push(ann);
  for (const n of Object.keys(ocrPages)) bucket(Number(n));

  for (const [pageNumber, list] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) {
    const page = pages[pageNumber - 1];
    if (!page) continue;

    const inverse = invertMatrix(await getViewportTransform(pageNumber));
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(...inverse),
      setLineCap(LineCapStyle.Round),
      setLineJoin(LineJoinStyle.Round)
    );

    // Lines the user re-typed are drawn as visible text, so skip their old OCR words
    const editedLines = new Set(
      list.filter((a) => a.type === 'textedit' && a.source === 'ocr').map((a) => a.lineId)
    );
    const ocrLines = (ocrPages[pageNumber]?.lines ?? []).filter((l) => !editedLines.has(l.id));
    if (ocrLines.length) drawOcrLayer(page, ocrLines);

    list.forEach((ann) => drawOne(page, ann));
    page.pushOperators(popGraphicsState());
  }

  if (replacedGlyphs > 0) {
    warnings.push(
      `${replacedGlyphs} character${replacedGlyphs === 1 ? '' : 's'} could not be embedded ` +
      '(the export font does not include them) and were replaced with "?".'
    );
  }

  return { bytes: await doc.save(), warnings };
};

const loadUnicodeFont = async () => {
  const { default: url } = await import('dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url');
  const response = await fetch(url);
  if (!response.ok) throw new Error('could not load the Unicode font');
  return response.arrayBuffer();
};

/**
 * Export the whole document - edits, annotations and OCR text - and download it.
 *
 * Order matters: the original text of edited lines is first removed from the file
 * (MuPDF), then the replacement text, annotations and OCR layer are written on top
 * (pdf-lib).
 */
export const exportAnnotatedPDF = async ({ pdfDoc, annotations, ocrResults = {}, filename }) => {
  let bytes = await pdfDoc.getData();
  const warnings = [];

  const nativeEdits = annotations.filter((a) => a.type === 'textedit' && a.source === 'native');
  let removedIds = new Set();
  if (nativeEdits.length) {
    const result = await removeTextLines(
      bytes,
      nativeEdits.map(({ id, page, baseline, x0, x1 }) => ({ id, page, baseline, x0, x1 }))
    );
    bytes = result.bytes;
    removedIds = result.removedIds;
    const missed = nativeEdits.length - removedIds.size;
    if (missed > 0) {
      warnings.push(
        `${missed} edited line${missed === 1 ? '' : 's'} could not be located in the file, so the ` +
        'original text is only covered, not removed.'
      );
    }
  }

  const built = await buildAnnotatedPdf(
    bytes,
    annotations,
    async (pageNumber) => {
      const page = await pdfDoc.getPage(pageNumber);
      return page.getViewport({ scale: 1 }).transform;
    },
    { ocrPages: ocrResults, removedIds, loadUnicodeFont }
  );
  warnings.push(...built.warnings);

  downloadBlob(new Blob([built.bytes], { type: 'application/pdf' }), filename);
  return { warnings };
};
