import { describe, it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { makePdf, pageContent, countOperator } from './helpers/pdf';

// A cover rectangle is the only filled shape in the text-edit tests, so counting
// fills ('f') counts covers. (pdf-lib draws rectangles as paths, not the `re` operator.)

// export.js pulls in pdf.js (browser-only) for its PNG exporter, which these tests don't touch.
vi.mock('../src/utils/pdf.js', () => ({ startPageRender: vi.fn() }));

const { buildAnnotatedPdf } = await import('../src/utils/export');
const { buildTextEdit } = await import('../src/utils/annotations');

const UPRIGHT = async () => [1, 0, 0, -1, 0, 792]; // pdf.js viewport transform, unrotated Letter page

const shape = (extra) => ({
  id: 1, page: 1, color: '#ff0000', strokeWidth: 2, opacity: 100, ...extra,
});
const rectangle = (extra) => shape({ type: 'rectangle', x: 10, y: 20, width: 100, height: 50, ...extra });
const text = (str, extra) => shape({ type: 'text', x: 72, y: 100, text: str, fontSize: 14, ...extra });

const build = async (annotations, options, pages = 1) =>
  buildAnnotatedPdf(await makePdf(pages), annotations, UPRIGHT, options);

describe('buildAnnotatedPdf', () => {
  it('produces a valid PDF with the same number of pages', async () => {
    const { bytes } = await build([rectangle()], undefined, 3);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3);
  });

  it('leaves pages without annotations untouched', async () => {
    const { bytes } = await build([rectangle({ page: 2 })], undefined, 2);
    expect(await pageContent(bytes, 0)).toBe('');
    expect(await pageContent(bytes, 1)).not.toBe('');
  });

  it('installs the inverse of the viewport transform so rotated pages line up', async () => {
    // Unrotated page: the viewport matrix is its own inverse
    const upright = await build([rectangle()]);
    expect(await pageContent(upright.bytes, 0)).toContain('1 0 0 -1 0 792 cm');

    // 90-degree page: viewport [0 1 -1 0 0 0] has inverse [0 -1 1 0 0 0]
    const rotated = await buildAnnotatedPdf(await makePdf(), [rectangle()], async () => [0, 1, -1, 0, 0, 0]);
    expect(await pageContent(rotated.bytes, 0)).toContain('0 -1 1 0 0 0 cm');
  });

  it('rejects a page whose transform cannot be inverted', async () => {
    await expect(
      buildAnnotatedPdf(await makePdf(), [rectangle()], async () => [0, 0, 0, 0, 0, 0])
    ).rejects.toThrow(/degenerate/i);
  });

  it('draws vector shapes, not images', async () => {
    const shapes = [
      rectangle({ id: 1 }),
      shape({ id: 2, type: 'highlight', x: 0, y: 0, width: 50, height: 10 }),
      shape({ id: 3, type: 'circle', x: 100, y: 100, radius: 20 }),
      shape({ id: 4, type: 'draw', path: [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }] }),
      shape({ id: 5, type: 'arrow', startX: 0, startY: 0, endX: 50, endY: 50, path: [] }),
    ];
    const { bytes, warnings } = await build(shapes);
    const content = await pageContent(bytes, 0);
    expect(warnings).toEqual([]);
    expect(content).toContain('1 0 0 RG');          // red stroke colour
    expect(countOperator(content, 'S')).toBe(4);    // rectangle, circle, freehand, arrow outlines
    expect(countOperator(content, 'f')).toBe(1);    // the highlight is the only filled shape
    expect(content).not.toMatch(/\bDo\b/);          // no embedded images
  });

  it('skips freehand strokes that have fewer than two points', async () => {
    const { bytes } = await build([shape({ type: 'draw', path: [{ x: 0, y: 0 }] })]);
    expect(countOperator(await pageContent(bytes, 0), 'S')).toBe(0);
  });

  describe('text', () => {
    it('writes real, selectable text', async () => {
      const { bytes, warnings } = await build([text('Hello')]);
      const content = await pageContent(bytes, 0);
      expect(warnings).toEqual([]);
      expect(content).toContain('BT');
      expect(content).toContain('Tj');
    });

    it('replaces characters outside Latin-1 and warns with the count', async () => {
      const { warnings } = await build([text('Привет')]);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/^6 characters/);
    });

    it('uses the singular for one replaced character', async () => {
      const { warnings } = await build([text('a\u4e2db')]);
      expect(warnings[0]).toMatch(/^1 character /);
    });
  });

  describe('text edits', () => {
    const line = { id: 'n1-0', source: 'native', text: 'Hello', x0: 72, x1: 102, baseline: 92, fontSize: 12, coverTop: 82, coverBottom: 95 };
    const edit = (sample, extra) => ({ id: 7, page: 1, ...buildTextEdit(line, 'Howdy', sample), ...extra });
    const busy = { bg: '#eeeeee', color: '#000000', flat: false };
    const plain = { bg: '#ffffff', color: '#000000', flat: true };

    it('paints no cover when the original text was removed from a non-flat background', async () => {
      const { bytes } = await build([edit(busy)], { removedIds: new Set([7]) });
      expect(countOperator(await pageContent(bytes, 0), 'f')).toBe(0);
    });

    it('covers the old text when it could not be removed', async () => {
      const { bytes } = await build([edit(busy)], { removedIds: new Set() });
      expect(countOperator(await pageContent(bytes, 0), 'f')).toBe(1);
    });

    it('covers on flat backgrounds even after removal (invisible, and safe)', async () => {
      const { bytes } = await build([edit(plain)], { removedIds: new Set([7]) });
      expect(countOperator(await pageContent(bytes, 0), 'f')).toBe(1);
    });

    it('always covers scanned text, which is part of the page image', async () => {
      const ocrLine = { ...line, id: 'o1-0', source: 'ocr' };
      const ann = { id: 7, page: 1, ...buildTextEdit(ocrLine, 'Howdy', busy) };
      const { bytes } = await build([ann], { removedIds: new Set([7]) });
      expect(countOperator(await pageContent(bytes, 0), 'f')).toBe(1);
    });

    it('still draws the replacement text, and nothing for an emptied line', async () => {
      const typed = await build([edit(busy)], { removedIds: new Set([7]) });
      expect(await pageContent(typed.bytes, 0)).toContain('Tj');

      const emptied = await build([edit(busy, { text: '' })], { removedIds: new Set([7]) });
      expect(await pageContent(emptied.bytes, 0)).not.toContain('Tj');
    });
  });

  describe('OCR text layer', () => {
    const word = { text: 'Hello', x0: 72, y0: 80, x1: 120, y1: 92 };
    const ocrPages = { 1: { lines: [{ id: 'o1-0', words: [word] }] } };

    it('adds invisible text so a scan becomes searchable', async () => {
      const { bytes } = await build([], { ocrPages });
      const content = await pageContent(bytes, 0);
      expect(content).toContain('3 Tr'); // text render mode 3 = invisible
      expect(content).toContain('Tj');
    });

    it('drops the OCR words of a line the user re-typed', async () => {
      const line = { id: 'o1-0', source: 'ocr', text: 'Hello', x0: 72, x1: 120, baseline: 90, fontSize: 12, coverTop: 80, coverBottom: 93 };
      const ann = { id: 9, page: 1, ...buildTextEdit(line, 'Howdy', { bg: '#fff', color: '#000', flat: true }) };
      const { bytes } = await build([ann], { ocrPages });
      expect(await pageContent(bytes, 0)).not.toContain('3 Tr');
    });

    it('leaves other pages alone', async () => {
      const { bytes } = await build([], { ocrPages }, 2);
      expect(await pageContent(bytes, 1)).toBe('');
    });
  });
});
