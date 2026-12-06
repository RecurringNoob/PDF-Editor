import { describe, it, expect, vi } from 'vitest';

// pdf.js needs browser APIs (DOMMatrix, ...) just to be imported, so tests use a
// stand-in. Util.transform is pdf.js's real matrix product.
vi.mock('pdfjs-dist', () => ({
  Util: {
    transform: (a, b) => [
      a[0] * b[0] + a[2] * b[1],
      a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3],
      a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4],
      a[1] * b[4] + a[3] * b[5] + a[5],
    ],
  },
}));

const { getNativeLines, isScannedPage, findLineAt } = await import('../src/utils/textLines');

// ---- helpers ----------------------------------------------------------------

/** Viewport transform of an unrotated 612x792 page (PDF y-up -> page y-down). */
const UPRIGHT = [1, 0, 0, -1, 0, 792];

/** A text run at PDF coordinates (x, y), `size` pt, `width` wide. */
const run = (str, x, y, { width = 30, size = 12, fontName = 'f1' } = {}) => ({
  str, width, fontName, transform: [size, 0, 0, size, x, y],
});

/** A fake pdf.js document whose single page holds `items`. */
const makeDoc = (items, { viewport = UPRIGHT, styles = {}, realFontName = null } = {}) => ({
  getPage: async () => ({
    getTextContent: async () => ({ items, styles }),
    getViewport: () => ({ transform: viewport }),
    getOperatorList: async () => ({}),
    commonObjs: {
      has: () => realFontName !== null,
      get: () => ({ name: realFontName }),
    },
  }),
});

const linesOf = async (items, options) => (await getNativeLines(makeDoc(items, options), 1)).lines;

// ---- extraction ---------------------------------------------------------------

describe('getNativeLines', () => {
  it('turns a text run into an editable line in y-down page units', async () => {
    const [line] = await linesOf([run('Hello', 72, 700)]);
    expect(line).toMatchObject({
      id: 'n1-0', source: 'native', text: 'Hello', x0: 72, x1: 102, baseline: 92, fontSize: 12,
    });
    expect(line.coverTop).toBeLessThan(line.baseline);
    expect(line.coverBottom).toBeGreaterThan(line.baseline);
  });

  it('joins neighbouring runs on one baseline, inserting a space for real gaps', async () => {
    const spaced = await linesOf([run('Hello', 72, 700), run('world', 106, 700)]);
    expect(spaced).toHaveLength(1);
    expect(spaced[0].text).toBe('Hello world');

    const touching = await linesOf([run('Hel', 72, 700, { width: 18 }), run('lo', 90.2, 700, { width: 12 })]);
    expect(touching[0].text).toBe('Hello');
  });

  it('splits columns / table cells separated by a wide gap into separate lines', async () => {
    const lines = await linesOf([run('Left', 72, 700), run('Right', 300, 700)]);
    expect(lines.map((l) => l.text)).toEqual(['Left', 'Right']);
  });

  it('orders lines top to bottom', async () => {
    const lines = await linesOf([run('Second', 72, 650), run('First', 72, 700)]);
    expect(lines.map((l) => l.text)).toEqual(['First', 'Second']);
    expect(lines.map((l) => l.id)).toEqual(['n1-0', 'n1-1']);
  });

  it('ignores whitespace-only runs', async () => {
    expect(await linesOf([run('   ', 72, 700)])).toEqual([]);
  });

  it('skips rotated runs, but still counts them as text so the page is not mistaken for a scan', async () => {
    const rotated = { str: 'Sideways', width: 40, fontName: 'f1', transform: [0, 12, -12, 0, 300, 400] };
    const info = await getNativeLines(makeDoc([rotated]), 1);
    expect(info.lines).toEqual([]);
    expect(info.charCount).toBe(8);
    expect(isScannedPage(info)).toBe(false);
  });

  it('detects bold, italic and serif from the real font name', async () => {
    const [line] = await linesOf([run('Title', 72, 700)], { realFontName: 'ABCDEF+Times-BoldItalic' });
    expect(line).toMatchObject({ family: 'serif', bold: true, italic: true });
  });

  it('detects monospace from the generic family', async () => {
    const [line] = await linesOf([run('code', 72, 700)], { styles: { f1: { fontFamily: 'monospace' } } });
    expect(line.family).toBe('mono');
  });

  it('caches per document and page', async () => {
    const doc = makeDoc([run('Hello', 72, 700)]);
    expect(getNativeLines(doc, 1)).toBe(getNativeLines(doc, 1));
  });

  // Found while writing these tests, not fixed yet. A page with /Rotate 180 maps text
  // right-to-left: the run STARTS at x=540 and extends LEFT, but extract() adds the
  // width to the right, so x1 lands at 620 on a 612pt page. The hover box, hit test and
  // MuPDF removal range are then all wrong. `it.fails` keeps CI green while the bug
  // exists and turns red when it is fixed, which is the prompt to delete the `.fails`.
  it.fails('KNOWN BUG: keeps lines on the page for 180-degree rotated pages', async () => {
    const upsideDown = [-1, 0, 0, 1, 612, 0];
    const [line] = await linesOf([run('Hello', 72, 700, { width: 80 })], { viewport: upsideDown });
    expect(line.x1).toBeLessThanOrEqual(612);
  });
});

// ---- scan detection and hit testing ------------------------------------------------

describe('isScannedPage', () => {
  it('treats pages with (almost) no text as scans', () => {
    expect(isScannedPage({ charCount: 0 })).toBe(true);
    expect(isScannedPage({ charCount: 2 })).toBe(true);
    expect(isScannedPage({ charCount: 3 })).toBe(false);
  });
});

describe('findLineAt', () => {
  const line = (id, x0, x1, baseline) => ({
    id, x0, x1, baseline, coverTop: baseline - 10, coverBottom: baseline + 3,
  });

  it('finds the line under a point', () => {
    const lines = [line('a', 10, 100, 50), line('b', 10, 100, 80)];
    expect(findLineAt(lines, 50, 48).id).toBe('a');
    expect(findLineAt(lines, 50, 82).id).toBe('b');
  });

  it('returns null away from any text', () => {
    const lines = [line('a', 10, 100, 50)];
    expect(findLineAt(lines, 50, 200)).toBeNull();
    expect(findLineAt(lines, 300, 48)).toBeNull();
    expect(findLineAt([], 0, 0)).toBeNull();
  });

  it('prefers the closest baseline where lines overlap', () => {
    const tight = [line('upper', 10, 100, 50), line('lower', 10, 100, 58)]; // cover boxes overlap
    expect(findLineAt(tight, 50, 53).id).toBe('upper');
    expect(findLineAt(tight, 50, 56).id).toBe('lower');
  });
});
