import { useState, useEffect, useCallback } from 'react';
import { loadPDFDocument } from '../utils/pdf';
import { SCALE_LIMITS } from '../constants';

const clampScale = (value) => {
  const clamped = Math.max(SCALE_LIMITS.MIN, Math.min(SCALE_LIMITS.MAX, value));
  // Round to avoid float drift (1.0 + 0.1 + 0.1 ... = 1.2000000000000002)
  return Math.round(clamped * 100) / 100;
};

/**
 * Manages the loaded PDF document, current page and zoom.
 * Rendering itself lives in the Canvas component, which owns the canvases.
 */
export const usePDF = () => {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [fileName, setFileName] = useState('document.pdf');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(1.0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Free the old document's worker resources whenever it is replaced / on unmount.
  useEffect(() => {
    return () => {
      pdfDoc?.destroy();
    };
  }, [pdfDoc]);

  /** Load a PDF file. Resolves to true on success. */
  const loadFile = useCallback(async (file) => {
    if (!file) return false;

    setIsLoading(true);
    setError(null);

    try {
      const pdf = await loadPDFDocument(file);
      setPdfDoc(pdf);
      setFileName(file.name || 'document.pdf');
      setTotalPages(pdf.numPages);
      setCurrentPage(1);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const goToPage = useCallback(
    (pageNumber) => {
      setCurrentPage(Math.max(1, Math.min(totalPages, pageNumber)));
    },
    [totalPages]
  );

  // The `typeof` guards matter: these are often wired straight to onClick, which
  // would otherwise pass the click event in as `step` and turn the scale into NaN.
  const zoomIn = useCallback((step) => {
    const amount = typeof step === 'number' ? step : SCALE_LIMITS.STEP;
    setScale((prev) => clampScale(prev + amount));
  }, []);

  const zoomOut = useCallback((step) => {
    const amount = typeof step === 'number' ? step : SCALE_LIMITS.STEP;
    setScale((prev) => clampScale(prev - amount));
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    pdfDoc,
    fileName,
    currentPage,
    totalPages,
    scale,
    isLoading,
    error,
    loadFile,
    goToPage,
    zoomIn,
    zoomOut,
    clearError,
  };
};
