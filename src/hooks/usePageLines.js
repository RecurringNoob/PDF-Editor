import { useState, useEffect } from 'react';
import { getNativeLines, isScannedPage } from '../utils/textLines';

/**
 * The editable text lines of the current page: the PDF's own text when it has
 * some, otherwise the OCR result for that page (if OCR has been run).
 */
export const usePageLines = (pdfDoc, pageNumber, ocrPage) => {
  const [loaded, setLoaded] = useState({ doc: null, page: null, info: { lines: [], charCount: 0 } });

  useEffect(() => {
    if (!pdfDoc) return undefined;
    let cancelled = false;
    getNativeLines(pdfDoc, pageNumber)
      .catch(() => ({ lines: [], charCount: 0 }))
      .then((info) => {
        if (!cancelled) setLoaded({ doc: pdfDoc, page: pageNumber, info });
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber]);

  const isReady = loaded.doc === pdfDoc && loaded.page === pageNumber;
  const isScanned = isReady && isScannedPage(loaded.info);

  const lines = !isReady ? [] : isScanned ? ocrPage?.lines ?? [] : loaded.info.lines;
  // Why there is nothing to edit, so the UI can say something accurate
  let emptyReason = null;
  if (isReady && lines.length === 0) emptyReason = isScanned ? 'scanned' : 'rotated';

  return {
    lines,
    emptyReason,
    isLoading: !!pdfDoc && !isReady,
    isScanned,
    hasOcr: !!ocrPage,
  };
};
