import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './projectHistory';

test('supports undo and redo state transitions cleanly', () => {
  let state = createHistory({ title: 'Initial' });
  assert.equal(canUndo(state), false);
  assert.equal(canRedo(state), false);

  state = pushHistory(state, { title: 'Edit 1' });
  state = pushHistory(state, { title: 'Edit 2' });
  assert.equal(state.present.title, 'Edit 2');
  assert.equal(canUndo(state), true);

  state = undoHistory(state);
  assert.equal(state.present.title, 'Edit 1');
  assert.equal(canRedo(state), true);

  state = redoHistory(state);
  assert.equal(state.present.title, 'Edit 2');
  assert.equal(canRedo(state), false);
});

test('clears redo future when pushing a new edit after undo', () => {
  let state = createHistory(1);
  state = pushHistory(state, 2);
  state = pushHistory(state, 3);
  state = undoHistory(state);
  assert.equal(state.present, 2);

  state = pushHistory(state, 99);
  assert.equal(state.present, 99);
  assert.equal(canRedo(state), false);
  assert.deepEqual(state.past, [1, 2]);
});

test('caps past stack to configured maximum entries', () => {
  let state = createHistory(0);
  for (let i = 1; i <= 15; i += 1) {
    state = pushHistory(state, i, 5);
  }
  assert.equal(state.present, 15);
  assert.equal(state.past.length, 5);
  assert.deepEqual(state.past, [10, 11, 12, 13, 14]);
});
