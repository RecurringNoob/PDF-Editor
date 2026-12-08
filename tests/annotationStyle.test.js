import { describe, it, expect } from 'vitest';
import { STYLE_PROPS, editableStyleProps, styleValues, stylePatch } from '../src/utils/annotationStyle';
import { HIGHLIGHT_HEIGHT_MULTIPLIER } from '../src/constants';

const defaults = { color: '#111111', strokeWidth: 3, fontSize: 16, opacity: 100 };

describe('editableStyleProps', () => {
  it('lists the properties that mean something for each kind of annotation', () => {
    expect(editableStyleProps({ type: 'rectangle' })).toEqual(['color', 'strokeWidth', 'opacity']);
    expect(editableStyleProps({ type: 'highlight' })).toEqual(['color', 'strokeWidth', 'opacity']);
    expect(editableStyleProps({ type: 'text' })).toEqual(['color', 'fontSize', 'opacity']);
    expect(editableStyleProps({ type: 'textedit' })).toEqual(['color', 'fontSize']);
  });

  it('is empty for unknown things or no selection', () => {
    expect(editableStyleProps({ type: 'mystery' })).toEqual([]);
    expect(editableStyleProps(null)).toEqual([]);
    expect(editableStyleProps(undefined)).toEqual([]);
  });

  it('only ever names real style properties', () => {
    for (const type of ['rectangle', 'circle', 'draw', 'arrow', 'highlight', 'text', 'textedit']) {
      for (const prop of editableStyleProps({ type })) expect(STYLE_PROPS).toContain(prop);
    }
  });
});

describe('styleValues', () => {
  it("shows the annotation's own values where they apply, defaults elsewhere", () => {
    const rect = { type: 'rectangle', color: '#ff0000', strokeWidth: 8, opacity: 40 };
    expect(styleValues(rect, defaults)).toEqual({ color: '#ff0000', strokeWidth: 8, fontSize: 16, opacity: 40 });
  });

  it('ignores a stored value for a property that does not apply', () => {
    const text = { type: 'text', color: '#00f', fontSize: 30, opacity: 70, strokeWidth: 99 };
    expect(styleValues(text, defaults).strokeWidth).toBe(3);
  });

  it('falls back to the default when the annotation lacks the value', () => {
    expect(styleValues({ type: 'rectangle' }, defaults)).toEqual(defaults);
  });
});

describe('stylePatch', () => {
  const rect = { type: 'rectangle', color: '#ff0000', strokeWidth: 2, opacity: 100 };

  it('sets a property that applies', () => {
    expect(stylePatch(rect, 'color', '#00ff00')).toEqual({ color: '#00ff00' });
    expect(stylePatch({ type: 'text', fontSize: 12 }, 'fontSize', 20)).toEqual({ fontSize: 20 });
  });

  it('does nothing for a property that does not apply', () => {
    expect(stylePatch(rect, 'fontSize', 30)).toBeNull();
    expect(stylePatch({ type: 'textedit', opacity: 100 }, 'opacity', 50)).toBeNull();
    expect(stylePatch({ type: 'mystery' }, 'color', '#000')).toBeNull();
  });

  it('does nothing when the value is already set', () => {
    expect(stylePatch(rect, 'strokeWidth', 2)).toBeNull();
  });

  it('resizes a highlight band around its centre line', () => {
    const band = { type: 'highlight', strokeWidth: 3, x: 10, y: 94, width: 50, height: 3 * HIGHLIGHT_HEIGHT_MULTIPLIER };
    const centre = band.y + band.height / 2;
    const patch = stylePatch(band, 'strokeWidth', 5);
    expect(patch.strokeWidth).toBe(5);
    expect(patch.height).toBe(5 * HIGHLIGHT_HEIGHT_MULTIPLIER);
    expect(patch.y + patch.height / 2).toBeCloseTo(centre);
  });

  it("changing a highlight's colour does not move it", () => {
    expect(stylePatch({ type: 'highlight', color: '#ff0', strokeWidth: 3, y: 0, height: 12 }, 'color', '#f0f')).toEqual({ color: '#f0f' });
  });
});
