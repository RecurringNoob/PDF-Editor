import { useState, useCallback, useRef, useEffect } from 'react';
import { recognizePage, disposeOcr } from '../utils/ocr';
import { OCR_LANGUAGES } from '../constants';

/**
 * OCR state for the open document. Results are kept per page and are dropped
 * automatically when a different document is opened.
 */
export const useOCR = (pdfDoc) => {
  const [store, setStore] = useState({ doc: null, pages: {} });
  const [progress, setProgress] = useState(null); // { page, index, total, fraction }
  const [language, setLanguage] = useState(OCR_LANGUAGES[0].code);
  const cancelRef = useRef(false);
  const runningRef = useRef(false);

  const results = store.doc === pdfDoc ? store.pages : {};

  // Free the OCR worker (large WASM heap) when the app unmounts
  useEffect(() => () => void disposeOcr(), []);

  /** Run OCR on the given page numbers, one after another. */
  const run = useCallback(
    async (pageNumbers) => {
      if (!pdfDoc || runningRef.current) return { errors: [] };
      runningRef.current = true;
      cancelRef.current = false;
      const errors = [];

      try {
        for (let i = 0; i < pageNumbers.length; i++) {
          if (cancelRef.current) break;
          const page = pageNumbers[i];
          setProgress({ page, index: i, total: pageNumbers.length, fraction: 0 });
          try {
            const { lines } = await recognizePage(pdfDoc, page, {
              lang: language,
              onFraction: (fraction) => setProgress((p) => (p ? { ...p, fraction } : p)),
            });
            setStore((prev) => ({
              doc: pdfDoc,
              pages: { ...(prev.doc === pdfDoc ? prev.pages : {}), [page]: { lines, lang: language } },
            }));
          } catch (err) {
            errors.push(`page ${page}: ${err.message}`);
            break;
          }
        }
      } finally {
        runningRef.current = false;
        setProgress(null);
      }
      return { errors };
    },
    [pdfDoc, language]
  );

  const cancel = useCallback(() => {
    cancelRef.current = true;
  }, []);

  return { results, progress, isRunning: progress !== null, language, setLanguage, run, cancel };
};
