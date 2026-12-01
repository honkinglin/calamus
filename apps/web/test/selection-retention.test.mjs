import test from 'node:test';
import assert from 'node:assert/strict';
import { retainedSelection } from '../src/selection-retention.ts';
test('retains only the exact committed edit and returns an independent selection', () => {
  const pending = { revision: 12, indices: [2, 3, 2] };
  assert.deepEqual(retainedSelection(pending, 12, 4), [2, 3]);
  assert.deepEqual(retainedSelection(pending, 13, 4), []);
  assert.deepEqual(retainedSelection(pending, 11, 4), []);
  const result = retainedSelection(pending, 12, 4);
  result.pop();
  assert.deepEqual(pending.indices, [2, 3, 2]);
});
test('absent or out-of-range pending selection cannot select unrelated strokes', () => {
  assert.deepEqual(retainedSelection(null, 12, 4), []);
  for (const index of [-1, 4, 0.5, NaN]) assert.deepEqual(retainedSelection({ revision: 12, indices: [0, index] }, 12, 4), []);
  assert.deepEqual(retainedSelection({ revision: 12, indices: [0] }, 12, 0), []);
});
