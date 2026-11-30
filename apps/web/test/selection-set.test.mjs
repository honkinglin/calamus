import test from 'node:test';
import assert from 'node:assert/strict';
import { selectStroke, selectionLabel } from '../src/selection-set.ts';
test('shift toggles membership without duplicates or mutating the existing selection', () => {
  const selected = Object.freeze([1, 3]);
  assert.deepEqual(selectStroke(selected, 2, true), [1, 3, 2]);
  assert.deepEqual(selectStroke(selected, 1, true), [3]);
  assert.deepEqual(selectStroke([3], 3, true), []);
  assert.deepEqual(selected, [1, 3]);
});
test('dragging selected strokes retains the group while another stroke replaces it', () => {
  assert.deepEqual(selectStroke([1, 3], 3, false), [1, 3]);
  assert.deepEqual(selectStroke([1, 3], 2, false), [2]);
  assert.deepEqual(selectStroke([], 0, false), [0]);
});
test('selection announcements distinguish empty, single and grouped selections', () => {
  assert.equal(selectionLabel([], 8), 'No stroke selected.');
  assert.equal(selectionLabel([3], 8), 'Stroke 4 of 8 selected.');
  assert.equal(selectionLabel([3, 5], 8), '2 of 8 strokes selected.');
});
