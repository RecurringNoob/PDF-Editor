import React, { useRef, useEffect } from 'react';
import { FONT_FAMILY } from '../../constants';

/**
 * Inline text entry, positioned so the typed text lands on the annotation's
 * baseline (x, y in page units) at the current zoom.
 */
const TextInput = ({
  x, y, scale, text, color, fontSize, onChange, onSubmit, onCancel,
  fontFamily = FONT_FAMILY, bold = false, italic = false,
  background, minWidth = 100, selectOnFocus = false,
}) => {
  const inputRef = useRef(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    // Defer one frame: the pointerdown that opened this input would otherwise
    // move focus away again and immediately blur (= submit) it.
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
      if (selectOnFocus) inputRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [selectOnFocus]);

  // Enter, Escape and blur can all fire for one gesture; only act on the first.
  const finish = (action) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    action();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(onSubmit);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(onCancel);
    }
  };

  const size = fontSize * scale;
  const pad = background ? size * 0.12 : 0; // opaque editors cover the old line fully

  return (
    <div className="absolute z-50" style={{ left: x * scale, top: (y - fontSize * 0.85) * scale - pad }}>
      <input
        ref={inputRef}
        type="text"
        className="bg-transparent border-b-2 border-blue-500 outline-none p-0 m-0"
        style={{
          fontSize: `${size}px`,
          lineHeight: 1,
          color,
          fontFamily,
          fontWeight: bold ? 'bold' : 'normal',
          fontStyle: italic ? 'italic' : 'normal',
          background: background ?? 'transparent',
          padding: `${pad}px 0`,
          minWidth,
          width: `${Math.max(minWidth, text.length * size * 0.6 + 20)}px`,
        }}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => finish(onSubmit)}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
};

export default TextInput;
