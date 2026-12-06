/**
 * True text removal using MuPDF.js (loaded lazily: its WASM is ~10 MB, so it is
 * only fetched the first time a PDF with edited text is exported).
 *
 * NOTE: MuPDF.js is dual-licensed AGPL / commercial. This is the only module that
 * depends on it, so it can be swapped for another engine if the licence doesn't fit.
 */

const SAME_LINE_TOLERANCE = 0.35; // fraction of font size
const PAD = 0.5;

/**
 * Find the exact bounds of the characters that make up each edited line, using
 * MuPDF's own text layout, so only those glyphs are redacted and neighbouring
 * lines are never clipped.
 */
const findLineRects = (page, edits) => {
  const chars = [];
  const stext = page.toStructuredText('preserve-whitespace');
  stext.walk({
    onChar(c, origin, font, size, quad) {
      chars.push({ x: origin[0], y: origin[1], size, quad });
    },
  });

  const rects = [];
  for (const edit of edits) {
    const hit = chars.filter(
      (ch) =>
        Math.abs(ch.y - edit.baseline) <= Math.max(1, ch.size * SAME_LINE_TOLERANCE) &&
        ch.x >= edit.x0 - 2 &&
        ch.x <= edit.x1 + 2
    );
    if (!hit.length) continue;

    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { quad } of hit) {
      for (let i = 0; i < 8; i += 2) {
        x0 = Math.min(x0, quad[i]);
        x1 = Math.max(x1, quad[i]);
        y0 = Math.min(y0, quad[i + 1]);
        y1 = Math.max(y1, quad[i + 1]);
      }
    }
    rects.push({ id: edit.id, rect: [x0 - PAD, y0, x1 + PAD, y1] });
  }
  return rects;
};

/**
 * Remove the original text of each edited line from the PDF content (not just
 * paint over it, so the old text can't be selected or extracted afterwards).
 *
 * @param {Uint8Array} bytes
 * @param {Array<{id:*, page:number, baseline:number, x0:number, x1:number}>} edits
 *        page is 1-based; coordinates are page units (y-down, 100% zoom)
 * @returns {Promise<{bytes: Uint8Array, removedIds: Set}>} removedIds = edits whose
 *          original text was found and removed
 */
export const removeTextLines = async (bytes, edits) => {
  const mupdf = await import('mupdf');
  const doc = mupdf.PDFDocument.openDocument(bytes, 'application/pdf');

  const byPage = new Map();
  for (const edit of edits) {
    if (!byPage.has(edit.page)) byPage.set(edit.page, []);
    byPage.get(edit.page).push(edit);
  }

  const removedIds = new Set();
  for (const [pageNumber, list] of byPage) {
    const page = doc.loadPage(pageNumber - 1);
    const rects = findLineRects(page, list);
    if (!rects.length) continue;
    for (const { rect } of rects) page.createAnnotation('Redact').setRect(rect);
    page.applyRedactions(false, 0); // no black box; leave images untouched
    rects.forEach(({ id }) => removedIds.add(id));
  }

  return { bytes: doc.saveToBuffer('').asUint8Array().slice(), removedIds };
};
