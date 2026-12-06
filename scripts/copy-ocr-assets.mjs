// Copies the OCR runtime (worker, WASM core, language data) into public/ocr so the
// app serves it itself: no CDN, works offline. Runs on postinstall / predev / prebuild.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nm = (...p) => path.join(root, 'node_modules', ...p);
const out = (...p) => path.join(root, 'public', 'ocr', ...p);

// Add a language: `npm i @tesseract.js-data/<code>`, list the code here and in
// OCR_LANGUAGES (src/constants/index.js).
const LANGUAGES = ['eng'];

// Only the LSTM cores are needed (Tesseract.js v6+). The worker picks the fastest
// variant the browser supports.
const CORES = ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'];

const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};

try {
  copy(nm('tesseract.js', 'dist', 'worker.min.js'), out('worker.min.js'));
  for (const core of CORES) copy(nm('tesseract.js-core', core), out('core', core));
  for (const lang of LANGUAGES) {
    copy(nm('@tesseract.js-data', lang, '4.0.0_best_int', `${lang}.traineddata.gz`), out('lang', `${lang}.traineddata.gz`));
  }
  console.log('OCR assets copied to public/ocr');
} catch (err) {
  console.warn('Could not copy OCR assets (OCR will be unavailable):', err.message);
}
