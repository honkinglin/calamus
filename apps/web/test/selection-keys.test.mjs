import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionCommand, cycleSelection } from '../src/selection-keys.ts';
const key = (key, overrides = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, defaultPrevented: false, repeat: false, ...overrides });
test('selection keys move in logical units with shift acceleration', () => {
  for (const [name, dx, dy] of [['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowUp', 0, -1], ['ArrowDown', 0, 1]]) {
    assert.deepEqual(selectionCommand(key(name)), { type: 'move', dx, dy });
    assert.deepEqual(selectionCommand(key(name, { shiftKey: true })), { type: 'move', dx: dx * 10, dy: dy * 10 });
  }
});
test('selection shortcuts preserve modifiers, composition, repeat and Tab navigation', () => {
  for (const flag of ['ctrlKey', 'metaKey', 'altKey', 'isComposing', 'defaultPrevented', 'repeat']) {
    assert.equal(selectionCommand(key('ArrowRight', { [flag]: true })), undefined);
    assert.equal(selectionCommand(key('Enter', { [flag]: true })), undefined);
  }
  for (const name of ['Tab', 'z', 's', 'b']) assert.equal(selectionCommand(key(name)), undefined);
});
test('keyboard selection cycles both directions and handles empty documents', () => {
  assert.deepEqual(selectionCommand(key('Enter')), { type: 'cycle', direction: 1 });
  assert.deepEqual(selectionCommand(key('Enter', { shiftKey: true })), { type: 'cycle', direction: -1 });
  assert.equal(cycleSelection(null, 3, 1), 0);
  assert.equal(cycleSelection(null, 3, -1), 2);
  assert.equal(cycleSelection(2, 3, 1), 0);
  assert.equal(cycleSelection(0, 3, -1), 2);
  assert.equal(cycleSelection(0, 0, 1), null);
});
