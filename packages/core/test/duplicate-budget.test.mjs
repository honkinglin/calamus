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

test('duplication accepts exactly 250000 points and counts duplicate indices only once', async () => {
  const { validateDocument } = await import('../dist/document.js');
  const stroke = { brush: { color: '#000', size: 1 }, points: Array.from({ length: 125000 }, (_, time) => ({ x: time % 1000, y: 0, pressure: null, time })) };
  const engine = fixture([stroke], 125000);
  let validated;
  engine.setStrokes = strokes => { validated = validateDocument({ schemaVersion: 1, width: 1000, height: 700, strokes }); };
  engine.duplicateStrokes([0, 0], 0, 0);
  assert.equal(validated.strokes.reduce((sum, item) => sum + item.points.length, 0), 250000);
  assert.deepEqual(validated.strokes[1].points.at(-1), stroke.points.at(-1));
  assert.notEqual(validated.strokes[0].points[0], validated.strokes[1].points[0]);
});

test('duplication accepts exactly 10000 strokes through shared document validation', async () => {
  const { validateDocument } = await import('../dist/document.js');
  const stroke = { brush: { color: '#000', size: 1 }, points: [{ x: 1, y: 2, pressure: 0.5, time: 0 }] };
  const engine = fixture(Array(9999).fill(stroke), 9999);
  let validated;
  engine.setStrokes = strokes => { validated = validateDocument({ schemaVersion: 1, width: 1000, height: 700, strokes }); };
  engine.duplicateStrokes([9998, 9998]);
  assert.equal(validated.strokes.length, 10000);
  assert.deepEqual(validated.strokes.at(-1).points[0], { x: 17, y: 18, pressure: 0.5, time: 0 });
});
