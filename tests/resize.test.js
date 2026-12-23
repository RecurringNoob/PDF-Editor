import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { resizePatch, findHandle } from '../src/utils/annotationResize';
import { buildAnnotatedPdf } from '../src/utils/export';

vi.mock('../src/utils/pdf', () => ({ startPageRender: vi.fn() }));

const box = { type: 'rectangle', x: 10, y: 10, width: 100, height: 50 };

describe('resizePatch', () => {
  it('keeps the opposite corner fixed', () => {
    expect(resizePatch(box, 'se', 10, 5)).toEqual({ x: 10, y: 10, width: 110, height: 55 });
  });
  it('flips when dragged past the opposite corner', () => {
    expect(resizePatch(box, 'nw', 150, 0)).toEqual({ x: 110, y: 10, width: 50, height: 50 });
  });
  it('moves one end of an arrow and its hit path', () => {
    const arrow = { type: 'arrow', startX: 0, startY: 0, endX: 10, endY: 0 };
    expect(resizePatch(arrow, 'end', 0, 10).path).toEqual([{ x: 0, y: 0 }, { x: 10, y: 10 }]);
  });
  it('finds handles only on resizable types', () => {
    expect(findHandle(box, 111, 61, 3).id).toBe('se');
    expect(findHandle({ type: 'text', x: 0, y: 0 }, 0, 0, 3)).toBeNull();
  });
});

describe('Unicode export', () => {
  it('embeds a fallback font instead of writing "?"', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 200]);
    const note = { id: 1, page: 1, type: 'text', x: 20, y: 80, text: 'Привет ₹ Ω', color: '#000000', fontSize: 24, opacity: 100 };
    const { bytes, warnings } = await buildAnnotatedPdf(await doc.save(), [note], async () => [1, 0, 0, -1, 0, 200], {
      loadUnicodeFont: async () => fs.readFileSync('node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf'),
    });
    expect(warnings).toEqual([]);
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
