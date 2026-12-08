import { HIGHLIGHT_HEIGHT_MULTIPLIER } from '../constants';

/**
 * Which style controls (colour, stroke width, font size, opacity) mean something for
 * which kind of annotation, and how changing one alters the annotation. Pure, so the
 * properties panel can edit a selected annotation and the rules can be tested.
 */

export const STYLE_PROPS = ['color', 'strokeWidth', 'fontSize', 'opacity'];

const EDITABLE = {
  rectangle: ['color', 'strokeWidth', 'opacity'],
  circle: ['color', 'strokeWidth', 'opacity'],
  draw: ['color', 'strokeWidth', 'opacity'],
  arrow: ['color', 'strokeWidth', 'opacity'],
  highlight: ['color', 'strokeWidth', 'opacity'], // stroke width sets the band's height
  text: ['color', 'fontSize', 'opacity'],
  // A text edit is always fully opaque (it replaces the original text)
  textedit: ['color', 'fontSize'],
};

/** The style properties that apply to this annotation. */
export const editableStyleProps = (annotation) => EDITABLE[annotation?.type] ?? [];

/**
 * The values the panel should show: the annotation's own for the properties that apply
 * to it, and the current defaults for the rest.
 */
export const styleValues = (annotation, defaults) => {
  const applies = editableStyleProps(annotation);
  const values = { ...defaults };
  for (const prop of applies) {
    if (annotation[prop] !== undefined) values[prop] = annotation[prop];
  }
  return values;
};

/**
 * The change to make to `annotation` when `prop` is set to `value`, or null when there is
 * nothing to do (the property doesn't apply to this annotation, or is already that value).
 */
export const stylePatch = (annotation, prop, value) => {
  if (!editableStyleProps(annotation).includes(prop)) return null;
  if (annotation[prop] === value) return null;

  if (annotation.type === 'highlight' && prop === 'strokeWidth') {
    // Resize the band around its centre line, like the highlighter that drew it
    const height = value * HIGHLIGHT_HEIGHT_MULTIPLIER;
    const centre = annotation.y + annotation.height / 2;
    return { strokeWidth: value, height, y: centre - height / 2 };
  }
  return { [prop]: value };
};
