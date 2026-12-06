import { FLAT_BACKGROUND_STDDEV } from '../constants';

const toHex = ([r, g, b]) =>
  '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Sample the rendered page under a rectangle to find the paper colour, the ink
 * colour and whether the background is flat enough to paint over invisibly.
 *
 * @param {HTMLCanvasElement} canvas  the rendered PDF page
 * @param {number} pixelScale         canvas pixels per page unit
 * @param {{x:number,y:number,width:number,height:number}} rect  page units
 */
export const sampleRegion = (canvas, pixelScale, rect) => {
  const x = Math.max(0, Math.floor(rect.x * pixelScale));
  const y = Math.max(0, Math.floor(rect.y * pixelScale));
  const w = Math.min(canvas.width - x, Math.ceil(rect.width * pixelScale));
  const h = Math.min(canvas.height - y, Math.ceil(rect.height * pixelScale));
  if (w < 1 || h < 1) return { bg: '#ffffff', color: '#000000', flat: true };

  const { data } = canvas.getContext('2d').getImageData(x, y, w, h);
  const pixels = [];
  for (let i = 0; i < data.length; i += 4) {
    pixels.push({ rgb: [data[i], data[i + 1], data[i + 2]], l: lum(data[i], data[i + 1], data[i + 2]) });
  }
  const ls = pixels.map((p) => p.l).sort((a, b) => a - b);
  const pct = (q) => ls[Math.min(ls.length - 1, Math.floor(q * ls.length))];

  // Light paper / dark ink is the usual case; handle light-on-dark too
  const lightBg = pct(0.5) > 128;
  const bgPixels = pixels.filter((p) => (lightBg ? p.l >= pct(0.7) : p.l <= pct(0.3)));
  const inkPixels = pixels.filter((p) => (lightBg ? p.l <= pct(0.03) : p.l >= pct(0.97)));

  const channel = (set, c) => median(set.map((p) => p.rgb[c]));
  const bg = [0, 1, 2].map((c) => channel(bgPixels, c));
  const ink = inkPixels.length ? [0, 1, 2].map((c) => channel(inkPixels, c)) : lightBg ? [0, 0, 0] : [255, 255, 255];

  const mean = bgPixels.reduce((s, p) => s + p.l, 0) / bgPixels.length;
  const std = Math.sqrt(bgPixels.reduce((s, p) => s + (p.l - mean) ** 2, 0) / bgPixels.length);

  return { bg: toHex(bg), color: toHex(ink), flat: std < FLAT_BACKGROUND_STDDEV };
};
