import { Util } from 'pdfjs-dist';
import { SCANNED_PAGE_MIN_CHARS } from '../constants';

/**
 * A "line" is the unit the Edit Text tool works on. Native lines come from the
 * PDF's own text (via pdf.js); OCR lines come from utils/ocr.js. Both share one
 * shape so the editor doesn't care where they came from:
 *
 *   { id, source: 'native' | 'ocr', text, x0, x1, baseline, fontSize,
 *     family: 'sans'|'serif'|'mono', bold, italic, coverTop, coverBottom }
 *
 * All coordinates are page units (100% zoom, y-down).
 */

const cache = new WeakMap(); // pdfDoc -> Map(pageNumber -> Promise<lines>)

const GAP_SPLIT = 2.5;  // a gap wider than this many font sizes starts a new line (columns/cells)
const SPACE_GAP = 0.15; // a gap wider than this many font sizes becomes a space
const BASELINE_TOLERANCE = 0.3;

const classify = (fontName, styles, page) => {
  let realName = '';
  try {
    if (page.commonObjs.has(fontName)) realName = page.commonObjs.get(fontName)?.name || '';
  } catch {
    /* font not loaded yet: fall back to the generic family below */
  }
  const generic = styles?.[fontName]?.fontFamily || '';
  const name = `${realName} ${generic}`;
  const isMono = /mono|courier|consolas/i.test(name);
  const isSerif =
    (/serif/i.test(generic) && !/sans/i.test(generic)) ||
    (/serif/i.test(realName) && !/sans/i.test(realName)) ||
    /times|georgia|garamond|palatino|minion|cambria/i.test(realName);
  const family = isMono ? 'mono' : isSerif ? 'serif' : 'sans';
  return {
    family,
    bold: /bold|black|heavy|semibold|demi/i.test(realName),
    italic: /italic|oblique/i.test(realName),
  };
};

const extract = async (pdfDoc, pageNumber) => {
  const page = await pdfDoc.getPage(pageNumber);
  const [content, viewport] = [await page.getTextContent(), page.getViewport({ scale: 1 })];
  // Loads the fonts so real font names (bold/italic) can be read; cheap if already rendered.
  await page.getOperatorList().catch(() => null);

  const items = [];
  let charCount = 0; // all text, including rotated runs (used to tell scans from real text)
  for (const item of content.items) {
    if (!item.str || !item.str.trim()) continue;
    charCount += item.str.trim().length;
    const m = Util.transform(viewport.transform, item.transform);
    const fontSize = Math.hypot(m[2], m[3]);
    // Upright, left-to-right text only. m is the run's matrix on screen (viewport applied,
    // so page rotation is already included): m[0] > 0 means it reads left to right, m[3] < 0
    // means glyphs point up (y is down on screen). Anything else can't be edited as a
    // horizontal line: sideways or sheared text, and also upside-down text, which is what an
    // unrotated-content page with /Rotate 180 produces. That text runs right to left from
    // its start point, so adding the width to x would put the line off the wrong side.
    if (
      fontSize < 1 ||
      m[0] <= 0 || m[3] >= 0 ||
      Math.abs(m[1]) > fontSize * 0.3 || Math.abs(m[2]) > fontSize * 0.3
    ) continue;
    items.push({ str: item.str, x: m[4], y: m[5], w: item.width, fontSize, fontName: item.fontName });
  }

  // 1. cluster by baseline
  items.sort((a, b) => a.y - b.y);
  const rows = [];
  for (const item of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(item.y - row.y) <= item.fontSize * BASELINE_TOLERANCE) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }

  // 2. within a row: left-to-right, split on wide gaps, join into lines
  const lines = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    let group = [];
    const flush = () => {
      if (!group.length) return;
      let text = '';
      group.forEach((it, i) => {
        if (i) {
          const prev = group[i - 1];
          const gap = it.x - (prev.x + prev.w);
          if (!prev.str.endsWith(' ') && !it.str.startsWith(' ') && gap > it.fontSize * SPACE_GAP) text += ' ';
        }
        text += it.str;
      });
      const main = group.reduce((a, b) => (b.str.length > a.str.length ? b : a));
      const fontSize = Math.max(...group.map((g) => g.fontSize));
      const last = group[group.length - 1];
      const baseline = main.y;
      lines.push({
        id: `n${pageNumber}-${lines.length}`,
        source: 'native',
        text: text.replace(/\s+$/, ''),
        x0: group[0].x,
        x1: last.x + last.w,
        baseline,
        fontSize,
        ...classify(main.fontName, content.styles, page),
        coverTop: baseline - fontSize * 0.85,
        coverBottom: baseline + fontSize * 0.22,
      });
      group = [];
    };
    for (const it of row.items) {
      const prev = group[group.length - 1];
      if (prev && it.x - (prev.x + prev.w) > it.fontSize * GAP_SPLIT) flush();
      group.push(it);
    }
    flush();
  }
  return { lines, charCount };
};

/**
 * Editable text lines found in the PDF's own text layer (cached per page).
 * Resolves to { lines, charCount }: charCount covers all text, editable or not.
 */
export const getNativeLines = (pdfDoc, pageNumber) => {
  let pages = cache.get(pdfDoc);
  if (!pages) cache.set(pdfDoc, (pages = new Map()));
  if (!pages.has(pageNumber)) pages.set(pageNumber, extract(pdfDoc, pageNumber));
  return pages.get(pageNumber);
};

/** True when a page has (almost) no real text, i.e. it is probably a scan. */
export const isScannedPage = (info) => info.charCount < SCANNED_PAGE_MIN_CHARS;

/** The line under a point (page units), preferring the closest baseline. */
export const findLineAt = (lines, x, y) => {
  let best = null;
  let bestDist = Infinity;
  for (const line of lines) {
    const top = line.coverTop - 1;
    const bottom = line.coverBottom + 1;
    if (x < line.x0 - 4 || x > line.x1 + 4 || y < top || y > bottom) continue;
    const dist = Math.abs(y - line.baseline);
    if (dist < bestDist) {
      best = line;
      bestDist = dist;
    }
  }
  return best;
};
