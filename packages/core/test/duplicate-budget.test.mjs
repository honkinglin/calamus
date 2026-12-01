import test from 'node:test';
import assert from 'node:assert/strict';
import { Calamus } from '../dist/index.js';

// Isolate preflight from Canvas rendering: rejected requests must never reach setStrokes.
function fixture(strokes, pointCount) {
  const engine = Object.create(Calamus.prototype);
  Object.assign(engine, { destroyed: false, strokes, pointCount, setStrokes() { assert.fail('must reject before allocating or editing'); } });
  return engine;
}
test('duplication rejects the aggregate point budget before mapping any samples', () => {
  const points = { length: 125001, map() { assert.fail('must not copy over-budget points'); } };
  const strokes = [{ points }];
  const engine = fixture(strokes, 125001);
  assert.throws(() => engine.duplicateStrokes([0, 0]), /too many points/);
  assert.equal(engine.strokes, strokes);
  assert.equal(engine.pointCount, 125001);
});
test('duplication counts multiple selected strokes before copying any one of them', () => {
  const points = { length: 10, map() { assert.fail('must preflight the whole group'); } };
  const engine = fixture([{ points }, { points }], 249985);
  assert.throws(() => engine.duplicateStrokes([1, 0]), /too many points/);
});
test('duplication rejects the stroke budget before accessing point data', () => {
  const stroke = { get points() { assert.fail('must reject the stroke budget first'); } };
  const engine = fixture(Array(10000).fill(stroke), 10000);
  assert.throws(() => engine.duplicateStrokes([0]), /stroke count/);
});
