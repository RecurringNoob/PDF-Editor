import { useState, useCallback } from 'react';

let nextId = 1;

/**
 * Annotation state. Annotations are kept in one immutable array (all pages);
 * every update produces a new array and reuses unchanged annotation objects, so
 * undo/redo snapshots share structure and cost almost nothing.
 */
export const useAnnotations = (currentPage) => {
  const [annotations, setAnnotations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const addAnnotation = useCallback(
    (annotationData) => {
      const annotation = { id: nextId++, page: currentPage, ...annotationData };
      setAnnotations((prev) => [...prev, annotation]);
      return annotation.id;
    },
    [currentPage]
  );

  const updateAnnotation = useCallback((id, patch) => {
    setAnnotations((prev) => prev.map((ann) => (ann.id === id ? { ...ann, ...patch } : ann)));
  }, []);

  const deleteAnnotation = useCallback((id) => {
    setAnnotations((prev) => prev.filter((ann) => ann.id !== id));
    setSelectedId((prev) => (prev === id ? null : prev));
  }, []);

  const selectAnnotation = useCallback((id) => setSelectedId(id), []);
  const deselectAnnotation = useCallback(() => setSelectedId(null), []);

  return {
    annotations,
    selectedId,
    addAnnotation,
    updateAnnotation,
    deleteAnnotation,
    selectAnnotation,
    deselectAnnotation,
    // Raw setter, used by undo/redo and when a new file is opened
    setAnnotations,
  };
};
