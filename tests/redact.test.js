import { describe, it, expect } from 'vitest';
import * as mupdf from 'mupdf';
import { removeTextLines } from '../src/utils/redact';
import { makeTextPdf } from './helpers/pdf';

// These run the real MuPDF WASM: they check that the coordinates the editor produces
// (pdf.js "page units": y-down, origin at the visible top-left) really find and remove
// the right glyphs. A mock could not catch a coordinate-space mismatch.

const extractText = (bytes) =>
  mupdf.PDFDocument.openDocument(bytes, 'application/pdf').loadPage(0).toStructuredText().asText();

// PDF y-up -> page-unit baseline on an unrotated 792pt-tall page
const baselineOf = (pdfY) => 792 - pdfY;

const TWO_LINES = [
  { text: 'Hello secret world', x: 72, y: 700 },
  { text: 'Keep me', x: 72, y: 650 },
];

describe('removeTextLines', () => {
  it('removes the edited line from the file, leaving other lines intact', async () => {
    const { bytes, widths } = await makeTextPdf(TWO_LINES);
    expect(extractText(bytes)).toContain('secret');

    const result = await removeTextLines(bytes, [
      { id: 'a', page: 1, baseline: baselineOf(700), x0: 72, x1: 72 + widths[0] },
    ]);

    expect([...result.removedIds]).toEqual(['a']);
    const after = extractText(result.bytes);
    expect(after).not.toContain('secret');
    expect(after).not.toContain('Hello');
    expect(after).toContain('Keep me');
  });

  it('reports edits it could not locate, and leaves the text alone', async () => {
    const { bytes, widths } = await makeTextPdf(TWO_LINES);
    const result = await removeTextLines(bytes, [
      { id: 'miss', page: 1, baseline: baselineOf(400), x0: 72, x1: 72 + widths[0] },
    ]);
    expect(result.removedIds.size).toBe(0);
    expect(extractText(result.bytes)).toContain('secret');
  });

  it('handles several edits at once', async () => {
    const { bytes, widths } = await makeTextPdf(TWO_LINES);
    const result = await removeTextLines(bytes, [
      { id: 'a', page: 1, baseline: baselineOf(700), x0: 72, x1: 72 + widths[0] },
      { id: 'b', page: 1, baseline: baselineOf(650), x0: 72, x1: 72 + widths[1] },
    ]);
    expect(result.removedIds).toEqual(new Set(['a', 'b']));
    expect(extractText(result.bytes).trim()).toBe('');
  });

  it('only touches text within the edit horizontally (two columns on one baseline)', async () => {
    const { bytes, widths } = await makeTextPdf([
      { text: 'LeftCell', x: 72, y: 700 },
      { text: 'RightCell', x: 300, y: 700 },
    ]);
    const baseline = baselineOf(700);

    const editLeft = await removeTextLines(bytes, [{ id: 'l', page: 1, baseline, x0: 72, x1: 72 + widths[0] }]);
    expect(extractText(editLeft.bytes)).not.toContain('LeftCell');
    expect(extractText(editLeft.bytes)).toContain('RightCell');

    const editRight = await removeTextLines(bytes, [{ id: 'r', page: 1, baseline, x0: 300, x1: 300 + widths[1] }]);
    expect(extractText(editRight.bytes)).not.toContain('RightCell');
    expect(extractText(editRight.bytes)).toContain('LeftCell');
  });

  it('lines up with pdf.js on a page with an offset CropBox', async () => {
    // The visible page starts at PDF (50, 400); pdf.js makes (50, 792) the top-left.
    // The text at PDF (72, 700) is therefore at page units x=22, baseline=92.
    const { bytes, widths } = await makeTextPdf(
      [{ text: 'Hello secret world', x: 72, y: 700 }],
      { cropBox: [50, 400, 400, 392] }
    );
    const result = await removeTextLines(bytes, [
      { id: 'a', page: 1, baseline: 92, x0: 22, x1: 22 + widths[0] },
    ]);
    expect(result.removedIds.has('a')).toBe(true);
    expect(extractText(result.bytes)).not.toContain('secret');
  });
});
