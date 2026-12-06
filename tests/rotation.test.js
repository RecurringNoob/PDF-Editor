import { describe, it, expect, vi, afterEach } from 'vitest';
import * as mupdf from 'mupdf';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';

// End to end, with the REAL libraries: pdf.js finds the editable lines (the app's
// textLines.js), then MuPDF removes them using the coordinates pdf.js produced. pdf.js
// itself only runs in a browser, so its Node "legacy" build stands in for it.
vi.mock('pdfjs-dist', async () => import('pdfjs-dist/legacy/build/pdf.mjs'));

const { getNativeLines, isScannedPage } = await import('../src/utils/textLines');
const { removeTextLines } = await import('../src/utils/redact');

const TEXT = 'Hello secret world';
const SIZE = 12;

/**
 * One-page PDF. `pageRotation` is the page's /Rotate; `textRotation` turns the text itself
 * (counter-clockwise, in degrees). Text turned by the same angle as the page appears upright
 * on screen; text left unturned on a rotated page appears sideways or upside down.
 */
const build = async (pageRotation, textRotation) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  if (pageRotation) page.setRotation(degrees(pageRotation));
  page.drawText(TEXT, { x: 300, y: 400, size: SIZE, font, rotate: degrees(textRotation) });
  return { bytes: await doc.save(), width: font.widthOfTextAtSize(TEXT, SIZE) };
};

const opened = [];
const open = async (bytes) => {
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  opened.push(pdf);
  return pdf;
};
afterEach(async () => {
  while (opened.length) await opened.pop().destroy();
});

const extractText = (bytes) =>
  mupdf.PDFDocument.openDocument(bytes, 'application/pdf').loadPage(0).toStructuredText().asText();

describe('text that appears upright on screen', () => {
  // [page /Rotate, text rotation]: the text is turned to cancel the page's rotation
  it.each([
    ['unrotated page', 0, 0],
    ['/Rotate 90', 90, 90],
    ['/Rotate 180', 180, 180],
    ['/Rotate 270', 270, 270],
  ])('%s: is found in page units and removed by MuPDF', async (_name, pageRotation, textRotation) => {
    const { bytes, width } = await build(pageRotation, textRotation);
    const pdf = await open(bytes);
    const viewport = (await pdf.getPage(1)).getViewport({ scale: 1 });

    const { lines } = await getNativeLines(pdf, 1);
    expect(lines).toHaveLength(1);
    const [line] = lines;

    // A sane box that is actually on the page, as wide as the real text
    expect(line.text).toBe(TEXT);
    expect(line.x0).toBeGreaterThanOrEqual(0);
    expect(line.x1).toBeLessThanOrEqual(viewport.width);
    expect(line.x1 - line.x0).toBeCloseTo(width, 0);
    expect(line.baseline).toBeGreaterThan(0);
    expect(line.baseline).toBeLessThan(viewport.height);

    // The coordinates the editor would send to the exporter really hit the glyphs
    expect(extractText(bytes)).toContain('secret');
    const { x0, x1, baseline } = line;
    const result = await removeTextLines(bytes, [{ id: 'a', page: 1, baseline, x0, x1 }]);
    expect(result.removedIds.has('a')).toBe(true);
    expect(extractText(result.bytes)).not.toContain('secret');
  });
});

describe('text that does not appear upright on screen', () => {
  // Not editable: reading it as a horizontal line gives wrong geometry. It must not be
  // offered, but it is still text, so the page must not be mistaken for a scan.
  it.each([
    ['upside down (/Rotate 180, text not turned)', 180, 0],
    ['sideways (/Rotate 90, text not turned)', 90, 0],
    ['sideways (/Rotate 270, text not turned)', 270, 0],
    ['upside down on an unrotated page', 0, 180],
    ['turned 90 degrees on an unrotated page', 0, 90],
  ])('%s', async (_name, pageRotation, textRotation) => {
    const { bytes } = await build(pageRotation, textRotation);
    const info = await getNativeLines(await open(bytes), 1);
    expect(info.lines).toEqual([]);
    expect(info.charCount).toBe(TEXT.length); // charCount counts the whole run, spaces included
    expect(isScannedPage(info)).toBe(false);
  });
});
