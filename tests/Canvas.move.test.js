// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';

// The real <Canvas>, with everything that needs a browser's PDF engine or a real 2D
// canvas replaced: page rendering resolves instantly, and the drawing functions are spies.
vi.mock('../src/utils/pdf', () => ({
  startPageRender: () => ({
    promise: Promise.resolve({ canvas: { width: 612, height: 792 }, width: 612, height: 792, outputScale: 1 }),
    cancel: () => {},
  }),
  getPixelRatio: () => 1,
  isCancelledError: () => false,
}));
vi.mock('../src/utils/rendering', () => ({
  renderAnnotations: vi.fn(),
  renderDraft: vi.fn(),
  renderHover: vi.fn(),
}));
vi.mock('../src/utils/textLines', () => ({ findLineAt: vi.fn(() => null) }));

const { default: Canvas } = await import('../src/components/canvas/Canvas');
const { renderAnnotations, renderDraft } = await import('../src/utils/rendering');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---- environment fakes ----------------------------------------------------------------
const fakeContext = {
  drawImage() {}, setTransform() {}, clearRect() {},
  font: '', measureText: (text) => ({ width: text.length * 7 }),
};
let frames;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeContext);
  // The canvas sits at the page origin, so client coordinates are screen pixels from its corner
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 612, height: 792 });
  Element.prototype.setPointerCapture ??= () => {};
  // Animation frames run only when the test says so (see flushFrames)
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb) => { frames.push(cb); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

const mounted = [];
afterEach(() => {
  while (mounted.length) act(() => mounted.pop().unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---- fixtures and helpers -----------------------------------------------------------------
const rectangle = { id: 1, page: 1, type: 'rectangle', x: 100, y: 100, width: 100, height: 50, strokeWidth: 2, color: '#f00', opacity: 100 };
const textEdit = {
  id: 3, page: 1, type: 'textedit', text: 'Hi', oldText: 'Hello', fontSize: 12, baseline: 400, x: 50, x0: 50, x1: 90,
  cover: { x: 48, y: 388, width: 44, height: 16 }, color: '#000', bg: '#fff', opacity: 100,
};

const mount = async (props = {}) => {
  const handlers = {
    onAnnotationSelect: vi.fn(), onAnnotationCreate: vi.fn(), onAnnotationMove: vi.fn(),
    onAnnotationUpdate: vi.fn(), onNotice: vi.fn(), onError: vi.fn(), onFileUpload: vi.fn(),
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push(root);
  const element = createElement(Canvas, {
    pdfDoc: {}, currentPage: 1, scale: 1, isLoading: false, currentTool: 'select',
    annotations: [rectangle, textEdit], selectedAnnotationId: null,
    lines: [], emptyReason: null, linesLoading: false,
    currentStyle: { color: '#00f', strokeWidth: 3, fontSize: 16, opacity: 100 },
    ...handlers, ...props,
  });
  await act(async () => root.render(element)); // lets the (mock) page render resolve
  flushFrames(); // a browser would already have run the frame the component schedules on mount
  renderAnnotations.mockClear(); // so tests only see the calls their own actions cause
  const [pdfCanvas, annoCanvas, draftCanvas] = container.querySelectorAll('canvas');
  return { ...handlers, draftCanvas, annoCanvas, pdfCanvas };
};

const pointer = (canvas, type, x, y, pointerId = 1) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  act(() => { canvas.dispatchEvent(event); });
};
const flushFrames = () => act(() => { while (frames.length) frames.shift()(0); });

/** Draw calls made on one canvas, newest last */
const callsOn = (canvas) => renderAnnotations.mock.calls.filter(([c]) => c === canvas);

describe('moving an annotation with the Select tool', () => {
  it('a plain click selects it and does not move it', async () => {
    const c = await mount();
    pointer(c.draftCanvas, 'pointerdown', 100, 125); // on the rectangle's left edge
    pointer(c.draftCanvas, 'pointerup', 100, 125);
    expect(c.onAnnotationSelect).toHaveBeenCalledWith(1);
    expect(c.onAnnotationMove).not.toHaveBeenCalled();
  });

  it('dragging commits ONE move, by the distance travelled', async () => {
    const c = await mount();
    pointer(c.draftCanvas, 'pointerdown', 100, 125);
    pointer(c.draftCanvas, 'pointermove', 115, 135);
    pointer(c.draftCanvas, 'pointermove', 130, 145);
    pointer(c.draftCanvas, 'pointerup', 130, 145);
    expect(c.onAnnotationSelect).toHaveBeenCalledWith(1);
    expect(c.onAnnotationMove).toHaveBeenCalledTimes(1);
    expect(c.onAnnotationMove).toHaveBeenCalledWith(1, 30, 20);
  });

  it('commits where the pointer is released, not where it last moved', async () => {
    const c = await mount();
    pointer(c.draftCanvas, 'pointerdown', 100, 125);
    pointer(c.draftCanvas, 'pointermove', 120, 125);
    pointer(c.draftCanvas, 'pointerup', 140, 125);
    expect(c.onAnnotationMove).toHaveBeenCalledWith(1, 40, 0);
  });

  it('previews on the draft canvas, hiding the original so it is not drawn twice', async () => {
    const c = await mount({ selectedAnnotationId: 1 });
    pointer(c.draftCanvas, 'pointerdown', 100, 125);
    pointer(c.draftCanvas, 'pointermove', 130, 145);
    flushFrames();

    // draft canvas: the annotation at its dragged position, still drawn as selected
    const [, preview, options] = callsOn(c.draftCanvas).at(-1);
    expect(preview).toHaveLength(1);
    expect(preview[0]).toMatchObject({ id: 1, x: 130, y: 120 });
    expect(options.selectedId).toBe(1);

    // annotation canvas: redrawn without the dragged annotation
    const [, shown] = callsOn(c.annoCanvas).at(-1);
    expect(shown.map((a) => a.id)).toEqual([3]);
  });

  it('brings the original back on the annotation canvas when the drag ends', async () => {
    const c = await mount();
    pointer(c.draftCanvas, 'pointerdown', 100, 125);
    pointer(c.draftCanvas, 'pointermove', 130, 145);
    pointer(c.draftCanvas, 'pointerup', 130, 145);
    const [, shown] = callsOn(c.annoCanvas).at(-1);
    expect(shown.map((a) => a.id).sort()).toEqual([1, 3]);
    expect(renderDraft).toHaveBeenLastCalledWith(c.draftCanvas, null, 1); // preview cleared
  });

  it('shows a grabbing cursor only while dragging', async () => {
    const c = await mount();
    expect(c.draftCanvas.style.cursor).toBe('default');
    pointer(c.draftCanvas, 'pointerdown', 100, 125);
    pointer(c.draftCanvas, 'pointermove', 130, 145);
    expect(c.draftCanvas.style.cursor).toBe('grabbing');
    pointer(c.draftCanvas, 'pointerup', 130, 145);
    expect(c.draftCanvas.style.cursor).toBe('default');
  });

  it('treats a tiny wobble as a click', async () => {
    const c = await mount();
    pointer(c.draftCanvas, 'pointerdown', 100, 125);
    pointer(c.draftCanvas, 'pointermove', 102, 126);
    pointer(c.draftCanvas, 'pointerup', 102, 126);
    expect(c.onAnnotationMove).not.toHaveBeenCalled();
  });

  describe('Escape and cancel', () => {
    it('Escape abandons the drag: nothing is committed', async () => {
      const c = await mount();
      pointer(c.draftCanvas, 'pointerdown', 100, 125);
      pointer(c.draftCanvas, 'pointermove', 130, 145);
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
      pointer(c.draftCanvas, 'pointermove', 160, 175);
      pointer(c.draftCanvas, 'pointerup', 160, 175);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
      expect(c.draftCanvas.style.cursor).toBe('default');
    });

    it('a cancelled pointer (e.g. a touch interrupted by the system) commits nothing', async () => {
      const c = await mount();
      pointer(c.draftCanvas, 'pointerdown', 100, 125);
      pointer(c.draftCanvas, 'pointermove', 130, 145);
      pointer(c.draftCanvas, 'pointercancel', 130, 145);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
    });

    it('ignores a second pointer (e.g. another finger) while one is dragging', async () => {
      const c = await mount();
      pointer(c.draftCanvas, 'pointerdown', 100, 125, 1);
      pointer(c.draftCanvas, 'pointermove', 400, 400, 2);
      flushFrames();
      expect(callsOn(c.draftCanvas)).toHaveLength(0); // the stray finger started no drag and no preview
      expect(c.draftCanvas.style.cursor).toBe('default');
      pointer(c.draftCanvas, 'pointerup', 400, 400, 2);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
      pointer(c.draftCanvas, 'pointermove', 130, 145, 1);
      pointer(c.draftCanvas, 'pointerup', 130, 145, 1);
      expect(c.onAnnotationMove).toHaveBeenCalledWith(1, 30, 20);
    });
  });

  describe('zoom', () => {
    it('converts screen distance to page units', async () => {
      const c = await mount({ scale: 2 }); // page point (100,125) is at screen (200,250)
      pointer(c.draftCanvas, 'pointerdown', 200, 250);
      pointer(c.draftCanvas, 'pointermove', 260, 290);
      pointer(c.draftCanvas, 'pointerup', 260, 290);
      expect(c.onAnnotationMove).toHaveBeenCalledWith(1, 30, 20);
    });

    // The two tests below pick movements where screen pixels and page units DISAGREE about
    // whether the 4px threshold was crossed, so they fail if the threshold is measured in
    // the wrong space.
    it('zoomed out: 3 screen px is 6 page units, but still only a click', async () => {
      const c = await mount({ scale: 0.5 }); // page (100,125) is at screen (50,62.5)
      pointer(c.draftCanvas, 'pointerdown', 50, 62.5);
      pointer(c.draftCanvas, 'pointermove', 53, 62.5);
      pointer(c.draftCanvas, 'pointerup', 53, 62.5);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
    });

    it('zoomed in: 3 screen px is only a click too', async () => {
      const c = await mount({ scale: 2 });
      pointer(c.draftCanvas, 'pointerdown', 200, 250);
      pointer(c.draftCanvas, 'pointermove', 203, 250);
      pointer(c.draftCanvas, 'pointerup', 203, 250);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
    });

    it('zoomed in: 5 screen px is only 2.5 page units, but already a drag', async () => {
      const c = await mount({ scale: 2 });
      pointer(c.draftCanvas, 'pointerdown', 200, 250);
      pointer(c.draftCanvas, 'pointermove', 205, 250);
      pointer(c.draftCanvas, 'pointerup', 205, 250);
      expect(c.onAnnotationMove).toHaveBeenCalledWith(1, 2.5, 0);
    });
  });

  describe('things that must not move', () => {
    it('a text edit can be selected but not dragged', async () => {
      const c = await mount();
      pointer(c.draftCanvas, 'pointerdown', 60, 395); // inside its cover
      pointer(c.draftCanvas, 'pointermove', 160, 495);
      pointer(c.draftCanvas, 'pointerup', 160, 495);
      expect(c.onAnnotationSelect).toHaveBeenCalledWith(3);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
    });

    it('dragging on empty space deselects and moves nothing', async () => {
      const c = await mount({ selectedAnnotationId: 1 });
      pointer(c.draftCanvas, 'pointerdown', 500, 600);
      pointer(c.draftCanvas, 'pointermove', 550, 650);
      pointer(c.draftCanvas, 'pointerup', 550, 650);
      expect(c.onAnnotationSelect).toHaveBeenCalledWith(null);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
    });

    it('with a drawing tool, dragging over a shape draws a new one instead of moving it', async () => {
      const c = await mount({ currentTool: 'rectangle' });
      pointer(c.draftCanvas, 'pointerdown', 100, 125);
      pointer(c.draftCanvas, 'pointermove', 180, 200);
      pointer(c.draftCanvas, 'pointerup', 180, 200);
      expect(c.onAnnotationMove).not.toHaveBeenCalled();
      expect(c.onAnnotationCreate).toHaveBeenCalledTimes(1);
      expect(c.onAnnotationCreate.mock.calls[0][0]).toMatchObject({ type: 'rectangle', x: 100, y: 125, width: 80, height: 75 });
    });
  });
});
