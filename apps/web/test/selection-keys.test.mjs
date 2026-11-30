import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionCommand, cycleSelection, consumeSelectionCommand } from '../src/selection-keys.ts';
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

test('held keys and keys during pointer dragging are consumed without editing or scrolling', () => {
  for (const dragging of [false, true]) {
    for (const repeat of [false, true]) {
      for (const name of ['Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
        const calls = [];
        const event = { ...key(name, { repeat }), preventDefault: () => calls.push('prevent'), stopPropagation: () => calls.push('stop') };
        const command = consumeSelectionCommand(event, dragging);
        assert.deepEqual(calls, ['prevent', 'stop']);
        assert.equal(command !== undefined, !dragging && !repeat);
      }
    }
  }
});
test('selection consumption leaves Tab, undo, save and composition to their owners', () => {
  for (const event of [key('Tab'), key('z', { metaKey: true }), key('s', { ctrlKey: true }), key('ArrowDown', { isComposing: true }), key('Enter', { defaultPrevented: true })]) {
    assert.equal(consumeSelectionCommand({ ...event, preventDefault: () => assert.fail('unexpected prevention'), stopPropagation: () => assert.fail('unexpected propagation stop') }, true), undefined);
  }
});

test('select all accepts platform modifiers but preserves other modified shortcuts', () => {
  for (const modifier of ['ctrlKey', 'metaKey']) {
    assert.deepEqual(selectionCommand(key('a', { [modifier]: true })), { type: 'all' });
    assert.deepEqual(selectionCommand(key('A', { [modifier]: true })), { type: 'all' });
    for (const flag of ['shiftKey', 'altKey', 'isComposing', 'repeat', 'defaultPrevented']) {
      assert.equal(selectionCommand(key('a', { [modifier]: true, [flag]: true })), undefined);
    }
  }
  assert.equal(selectionCommand(key('a')), undefined);
});

test('selection deletion is unmodified, nonrepeating and suppressed during drag', () => {
  for (const name of ['Delete', 'Backspace']) {
    assert.deepEqual(selectionCommand(key(name)), { type: 'remove' });
    for (const flag of ['shiftKey', 'ctrlKey', 'metaKey', 'altKey', 'isComposing', 'repeat', 'defaultPrevented']) assert.equal(selectionCommand(key(name, { [flag]: true })), undefined);
    const calls = [];
    assert.equal(consumeSelectionCommand({ ...key(name), preventDefault: () => calls.push('prevent'), stopPropagation: () => calls.push('stop') }, true), undefined);
    assert.deepEqual(calls, ['prevent', 'stop']);
  }
});
