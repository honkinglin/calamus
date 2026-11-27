import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionPoint, ownsSelectionPointer } from '../src/selection-coordinates.ts';

test('selection coordinates preserve logical position at zoom and scroll offsets', () => {
  for (const scale of [0.5, 1, 2, 3]) {
    const bounds = { left: -143, top: 87, width: 1000 * scale, height: 700 * scale };
    assert.deepEqual(selectionPoint(-143 + 200 * scale, 87 + 350 * scale, bounds), { x: 200, y: 350 });
    assert.deepEqual(selectionPoint(-143 - 10 * scale, 87 + 710 * scale, bounds), { x: -10, y: 710 });
  }
});

test('selection coordinates reject collapsed or nonfinite geometry without producing a move', () => {
  const valid = { left: 0, top: 0, width: 1000, height: 700 };
  for (const key of ['left', 'top', 'width', 'height']) {
    for (const value of [NaN, Infinity, -Infinity]) assert.equal(selectionPoint(10, 20, { ...valid, [key]: value }), null);
  }
  for (const value of [0, -1]) {
    assert.equal(selectionPoint(10, 20, { ...valid, width: value }), null);
    assert.equal(selectionPoint(10, 20, { ...valid, height: value }), null);
  }
  assert.equal(selectionPoint(NaN, 20, valid), null);
  assert.equal(selectionPoint(10, Infinity, valid), null);
  assert.equal(selectionPoint(Number.MAX_VALUE, 0, { ...valid, width: Number.MIN_VALUE }), null);
});

test('secondary pointer cancellation cannot terminate the selected drag', () => {
  assert.equal(ownsSelectionPointer({ id: 4 }, 4), true);
  assert.equal(ownsSelectionPointer({ id: 4 }, 5), false);
  assert.equal(ownsSelectionPointer(null, 4), false);
});
