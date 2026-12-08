import { useState, useMemo } from 'react';
import {
  DEFAULT_COLORS,
  STROKE_WIDTH_LIMITS,
  FONT_SIZE_LIMITS,
  OPACITY_LIMITS,
} from '../constants';
import { STYLE_PROPS, editableStyleProps, styleValues, stylePatch } from '../utils/annotationStyle';

/**
 * The style controls (colour, stroke width, font size, opacity).
 *
 * With nothing selected they set the style used for NEW annotations (`currentStyle`).
 * With an annotation selected they edit THAT annotation instead: they show its values,
 * hide the controls that don't apply to its type, and send changes to it. A whole slider
 * drag is one undo step (see the `coalesce` key in utils/annotationsReducer.js).
 *
 * `panel` can be spread straight onto <PropertiesPanel>.
 */
export const useStyleEditing = ({ annotations, selectedId, updateAnnotation }) => {
  const [color, setColor] = useState(DEFAULT_COLORS[1]);
  const [strokeWidth, setStrokeWidth] = useState(STROKE_WIDTH_LIMITS.DEFAULT);
  const [fontSize, setFontSize] = useState(FONT_SIZE_LIMITS.DEFAULT);
  const [opacity, setOpacity] = useState(OPACITY_LIMITS.DEFAULT);

  const currentStyle = { color, strokeWidth, fontSize, opacity };

  const selected = useMemo(
    () => annotations.find((a) => a.id === selectedId) ?? null,
    [annotations, selectedId]
  );

  const shown = selected ? styleValues(selected, currentStyle) : currentStyle;
  const applies = selected ? editableStyleProps(selected) : STYLE_PROPS;

  const changer = (prop, setDefault) => (value) => {
    if (!selected) return setDefault(value);
    const patch = stylePatch(selected, prop, value);
    if (patch) updateAnnotation(selected.id, patch, { coalesce: `style:${selected.id}:${prop}` });
  };

  return {
    currentStyle,
    panel: {
      selectedColor: shown.color,
      onColorChange: changer('color', setColor),
      strokeWidth: shown.strokeWidth,
      onStrokeWidthChange: changer('strokeWidth', setStrokeWidth),
      fontSize: shown.fontSize,
      onFontSizeChange: changer('fontSize', setFontSize),
      opacity: shown.opacity,
      onOpacityChange: changer('opacity', setOpacity),
      styleControls: Object.fromEntries(STYLE_PROPS.map((prop) => [prop, applies.includes(prop)])),
    },
  };
};
