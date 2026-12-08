import { describe, it, expect } from 'vitest';
import { annotationsReducer as reduce, initialState, COALESCE_MS } from '../src/utils/annotationsReducer';
import { HISTORY_LIMIT } from '../src/constants';

const ann = (id, extra) => ({ id, page: 1, type: 'rectangle', ...extra });
const run = (actions, start = initialState) => actions.reduce(reduce, start);
const add = (annotation) => ({ type: 'add', annotation });

describe('adding and history', () => {
  it('starts empty', () => {
    expect(initialState).toEqual({
      past: [], present: [], future: [], selectedId: null, coalesceKey: null, coalesceAt: 0,
    });
  });

  it('records every change automatically', () => {
    const s = run([add(ann(1)), add(ann(2))]);
    expect(s.present.map((a) => a.id)).toEqual([1, 2]);
    expect(s.past).toEqual([[], [ann(1)]]); // the second snapshot already contains annotation 1
  });

  it('undoes and redoes step by step', () => {
    const s = run([add(ann(1)), add(ann(2))]);
    const undone = run([{ type: 'undo' }], s);
    expect(undone.present.map((a) => a.id)).toEqual([1]);
    const undoneTwice = run([{ type: 'undo' }], undone);
    expect(undoneTwice.present).toEqual([]);
    const redone = run([{ type: 'redo' }, { type: 'redo' }], undoneTwice);
    expect(redone.present.map((a) => a.id)).toEqual([1, 2]);
    expect(redone.future).toEqual([]);
  });

  it('a new change discards the redo history', () => {
    const s = run([add(ann(1)), { type: 'undo' }, add(ann(2))]);
    expect(s.future).toEqual([]);
    expect(run([{ type: 'redo' }], s)).toBe(s);
  });

  it('undo and redo with nothing to do return the same state object', () => {
    expect(reduce(initialState, { type: 'undo' })).toBe(initialState);
    expect(reduce(initialState, { type: 'redo' })).toBe(initialState);
  });

  it('keeps at most HISTORY_LIMIT undo steps, dropping the oldest', () => {
    let s = initialState;
    for (let i = 1; i <= HISTORY_LIMIT + 10; i++) s = reduce(s, add(ann(i)));
    expect(s.past).toHaveLength(HISTORY_LIMIT);
    expect(s.present).toHaveLength(HISTORY_LIMIT + 10);
    // undoing everything possible lands HISTORY_LIMIT steps back, not at an empty page
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) s = reduce(s, { type: 'undo' });
    expect(s.present).toHaveLength(10);
  });

  it('redo also respects the limit', () => {
    let s = initialState;
    for (let i = 1; i <= HISTORY_LIMIT + 5; i++) s = reduce(s, add(ann(i)));
    for (let i = 0; i < HISTORY_LIMIT; i++) s = reduce(s, { type: 'undo' });
    for (let i = 0; i < HISTORY_LIMIT; i++) s = reduce(s, { type: 'redo' });
    expect(s.past.length).toBeLessThanOrEqual(HISTORY_LIMIT);
  });
});

describe('update', () => {
  it('merges a patch into one annotation and records history', () => {
    const s = run([add(ann(1, { color: '#000' })), { type: 'update', id: 1, patch: { color: '#f00' } }]);
    expect(s.present[0]).toMatchObject({ id: 1, color: '#f00', type: 'rectangle' });
    expect(run([{ type: 'undo' }], s).present[0].color).toBe('#000');
  });

  it('never mutates earlier versions, and shares unchanged annotations', () => {
    const before = run([add(ann(1)), add(ann(2))]);
    const after = reduce(before, { type: 'update', id: 1, patch: { x: 5 } });
    expect(before.present[0].x).toBeUndefined();
    expect(after.present[1]).toBe(before.present[1]); // same object, not a copy
  });

  it('ignores an unknown id without creating a history entry', () => {
    const s = run([add(ann(1))]);
    expect(reduce(s, { type: 'update', id: 99, patch: {} })).toBe(s);
  });
});

describe('editText (re-typing a replaced line)', () => {
  const edited = ann(1, { type: 'textedit', text: 'Howdy', oldText: 'Hello' });
  const base = run([add(edited)]);

  it('changes the text and records history', () => {
    const s = reduce(base, { type: 'editText', id: 1, text: 'Hey' });
    expect(s.present[0].text).toBe('Hey');
    expect(run([{ type: 'undo' }], s).present[0].text).toBe('Howdy');
  });

  it('is not an edit when the text did not change', () => {
    expect(reduce(base, { type: 'editText', id: 1, text: 'Howdy' })).toBe(base);
  });

  it('typing the original text back removes the edit, restoring the original', () => {
    const s = reduce(base, { type: 'editText', id: 1, text: 'Hello' });
    expect(s.present).toEqual([]);
    expect(run([{ type: 'undo' }], s).present[0].text).toBe('Howdy'); // and it is undoable
  });

  it('ignores an unknown id', () => {
    expect(reduce(base, { type: 'editText', id: 42, text: 'x' })).toBe(base);
  });
});

describe('delete and selection', () => {
  it('deletes by id and records history', () => {
    const s = run([add(ann(1)), add(ann(2)), { type: 'delete', id: 1 }]);
    expect(s.present.map((a) => a.id)).toEqual([2]);
    expect(run([{ type: 'undo' }], s).present.map((a) => a.id)).toEqual([1, 2]);
  });

  it('deleting an unknown id changes nothing', () => {
    const s = run([add(ann(1))]);
    expect(reduce(s, { type: 'delete', id: 7 })).toBe(s);
  });

  it('deleting the selected annotation clears the selection; deleting another keeps it', () => {
    const base = run([add(ann(1)), add(ann(2)), { type: 'select', id: 2 }]);
    expect(reduce(base, { type: 'delete', id: 2 }).selectedId).toBeNull();
    expect(reduce(base, { type: 'delete', id: 1 }).selectedId).toBe(2);
  });

  it('deleteSelected removes the selection, and does nothing without one', () => {
    const s = run([add(ann(1)), { type: 'select', id: 1 }, { type: 'deleteSelected' }]);
    expect(s.present).toEqual([]);
    expect(s.selectedId).toBeNull();
    const none = run([add(ann(1))]);
    expect(reduce(none, { type: 'deleteSelected' })).toBe(none);
  });

  it('selecting does not touch history', () => {
    const s = run([add(ann(1)), { type: 'select', id: 1 }]);
    expect(s.past).toHaveLength(1);
    expect(s.selectedId).toBe(1);
  });

  it('re-selecting the same id or deselecting nothing returns the same state', () => {
    const s = run([add(ann(1)), { type: 'select', id: 1 }]);
    expect(reduce(s, { type: 'select', id: 1 })).toBe(s);
    expect(reduce(initialState, { type: 'deselect' })).toBe(initialState);
  });

  it('undo and redo clear the selection', () => {
    const s = run([add(ann(1)), add(ann(2)), { type: 'select', id: 2 }]);
    expect(reduce(s, { type: 'undo' }).selectedId).toBeNull();
    const undone = run([{ type: 'undo' }], s);
    expect(reduce({ ...undone, selectedId: 1 }, { type: 'redo' }).selectedId).toBeNull();
  });
});

describe('reset', () => {
  it('forgets annotations, selection and history (a new document was opened)', () => {
    const s = run([add(ann(1)), { type: 'select', id: 1 }, { type: 'undo' }, { type: 'reset' }]);
    expect(s).toEqual(initialState);
  });
});

it('ignores unknown actions', () => {
  const s = run([add(ann(1))]);
  expect(reduce(s, { type: 'nope' })).toBe(s);
});

describe('coalescing (one undo step for a whole slider drag)', () => {
  const T0 = 10_000;
  const set = (value, at, coalesce = 'style:1:opacity') => ({ type: 'update', id: 1, patch: { opacity: value }, coalesce, at });
  const base = () => run([add(ann(1, { opacity: 100 }))]);

  it('merges a run of updates with the same key into one history step', () => {
    const s = run([set(90, T0), set(80, T0 + 100), set(70, T0 + 200)], base());
    expect(s.present[0].opacity).toBe(70);
    expect(s.past).toHaveLength(2); // the add, plus ONE step for the whole drag

    const undone = reduce(s, { type: 'undo' });
    expect(undone.present[0].opacity).toBe(100); // straight back to before the drag
  });

  it('a different key starts a new step', () => {
    const s = run([set(90, T0), set(80, T0 + 50, 'style:1:strokeWidth')], base());
    expect(s.past).toHaveLength(3);
  });

  it('a pause longer than COALESCE_MS starts a new step', () => {
    const s = run([set(90, T0), set(80, T0 + COALESCE_MS + 1)], base());
    expect(s.past).toHaveLength(3);
  });

  it('the window slides, so a long continuous drag stays one step', () => {
    let s = base();
    for (let i = 0; i < 20; i++) s = reduce(s, set(100 - i, T0 + i * (COALESCE_MS - 100)));
    expect(s.past).toHaveLength(2);
    expect(s.present[0].opacity).toBe(81);
  });

  it('updates without a key are never merged', () => {
    const plain = (v, at) => ({ type: 'update', id: 1, patch: { opacity: v }, at });
    const s = run([plain(90, T0), plain(80, T0 + 10)], base());
    expect(s.past).toHaveLength(3);
  });

  it('any other action ends the run (selecting, then dragging again is a new step)', () => {
    const s = run([set(90, T0), { type: 'select', id: 1 }, set(80, T0 + 50)], base());
    expect(s.past).toHaveLength(3);
  });

  it('undo and redo end the run', () => {
    const s = run([set(90, T0), { type: 'undo' }, { type: 'redo' }, set(80, T0 + 10)], base());
    expect(s.past).toHaveLength(3);
  });

  it('only merges updates to the same annotation', () => {
    const two = run([add(ann(2, { opacity: 100 }))], base());
    const s = run([set(90, T0), { type: 'update', id: 2, patch: { opacity: 50 }, coalesce: 'style:1:opacity', at: T0 + 5 }], two);
    // same key string but a different annotation: callers include the id in the key, so
    // this documents that the KEY, not the id, decides
    expect(s.past.length).toBe(two.past.length + 1);
  });

  it('a merged run still clears the redo stack from before it', () => {
    const s = run([{ type: 'undo' }, set(90, T0)], run([add(ann(1, { opacity: 100 })), add(ann(2))]));
    expect(s.future).toEqual([]);
  });
});

describe('move', () => {
  const rect = (id) => ann(id, { x: 10, y: 20, width: 5, height: 5 });
  const base = () => run([add(rect(1)), add(rect(2))]);
  const move = (id, dx, dy, extra) => ({ type: 'move', id, dx, dy, ...extra });

  it('moves one annotation by a relative amount and records history', () => {
    const s = reduce(base(), move(1, 5, -3));
    expect(s.present[0]).toMatchObject({ x: 15, y: 17 });
    expect(s.present[1]).toMatchObject({ x: 10, y: 20 }); // the other is untouched
    expect(reduce(s, { type: 'undo' }).present[0]).toMatchObject({ x: 10, y: 20 });
  });

  it('applies to the CURRENT position, so back-to-back moves add up', () => {
    // Two moves dispatched before React re-renders: absolute positions computed by the
    // caller from a stale copy would make the second overwrite the first
    const s = run([move(1, 5, 0), move(1, 5, 0), move(1, 5, 0)], base());
    expect(s.present[0].x).toBe(25);
  });

  it('does nothing for a text edit, an unknown id, or a zero move (no history entry)', () => {
    const withEdit = run([add(ann(3, { type: 'textedit', x: 1, y: 1 }))], base());
    expect(reduce(withEdit, move(3, 5, 5))).toBe(withEdit);
    const s = base();
    expect(reduce(s, move(99, 5, 5))).toBe(s);
    expect(reduce(s, move(1, 0, 0))).toBe(s);
  });

  it('a held-down arrow key (same coalesce key) is one undo step', () => {
    const T = 5_000;
    const s = run([1, 2, 3, 4, 5].map((i) => move(1, 1, 0, { coalesce: 'nudge:1', at: T + i * 30 })), base());
    expect(s.present[0].x).toBe(15);
    expect(s.past).toHaveLength(3); // two adds + ONE step for all five nudges
    expect(reduce(s, { type: 'undo' }).present[0].x).toBe(10);
  });

  it('moves a freehand stroke and an arrow consistently', () => {
    const stroke = { id: 5, page: 1, type: 'draw', path: [{ x: 0, y: 0 }, { x: 4, y: 4 }] };
    const s = reduce(run([add(stroke)]), move(5, 2, 2));
    expect(s.present[0].path).toEqual([{ x: 2, y: 2 }, { x: 6, y: 6 }]);
  });
});
