import test from 'node:test';
import assert from 'node:assert/strict';
import { createSVG, parseDocument, drawStroke } from '@calamus/core';
import { createShapeGesture } from '../src/shape-gesture.ts';
import { selectionPoint } from '../src/selection-coordinates.ts';

const brush = { color: '#477c6c80', size: 8 };
const kinds = ['line', 'rectangle', 'ellipse'];
function draw(kind, bounds, constrained, reverse = false) {
  const logical = reverse ? [[280, 140], [80, 60]] : [[80, 60], [280, 140]];
  const points = logical.map(([x, y]) => selectionPoint(
    bounds.left + x * bounds.width / 1000,
    bounds.top + y * bounds.height / 700, bounds));
  const gesture = createShapeGesture();
  gesture.begin(7, kind, points[0], brush, 1, constrained);
  const preview = gesture.preview(7, points[1], 1);
  const stroke = gesture.finish(7, points[1], 1);
  assert.deepEqual(stroke, preview);
  return stroke;
}
const base = { left: 0, top: 0, width: 1000, height: 700 };

test('shape gestures preserve document and SVG output across zoom, scroll and reverse drags', () => {
  for (const kind of kinds) for (const constrained of [false, true]) for (const reverse of [false, true]) {
    const expected = draw(kind, base, constrained, reverse);
    for (const scale of [0.5, 1, 2, 3]) {
      const actual = draw(kind, { left: -143, top: 87, width: 1000 * scale, height: 700 * scale }, constrained, reverse);
      assert.deepEqual(actual, expected);
      assert.equal(createSVG([actual], 1000, 700), createSVG([expected], 1000, 700));
    }
  }
});

test('constrained transparent shapes retain geometry and color through JSON and SVG export', () => {
  const strokes = kinds.map(kind => draw(kind, base, true));
  const document = { schemaVersion: 1, width: 1000, height: 700, strokes };
  const restored = parseDocument(JSON.stringify(document));
  assert.deepEqual(restored, document);
  const svg = createSVG(restored.strokes, restored.width, restored.height);
  assert.equal(svg, createSVG(strokes, 1000, 700));
  assert.equal((svg.match(/<path /g) ?? []).length, 3);
  assert.equal((svg.match(/fill="#477c6c80"/g) ?? []).length, 3);
  assert.match(svg, /viewBox="0 0 1000 700"/);
  assert.doesNotMatch(svg, /NaN|Infinity|<rect/);
});

test('transparent shape canvas rendering and SVG use identical paths with one fill per shape', () => {
  for (const kind of kinds) {
    const stroke = draw(kind, base, true);
    const paths = []; let commands;
    const context = {
      globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none', shadowColor: 'rgba(0, 0, 0, 0)',
      beginPath() { commands = []; },
      moveTo(x, y) { commands.push(`M${x} ${y}`); },
      lineTo(x, y) { commands.push(`L${x} ${y}`); },
      closePath() { commands.push('Z'); },
      fill(rule) { assert.equal(rule, 'nonzero'); paths.push(commands.join(' ')); },
    };
    drawStroke(context, stroke);
    assert.equal(paths.length, 1);
    assert.equal(context.fillStyle, brush.color);
    assert.equal(createSVG([stroke], 1000, 700).match(/ d="([^"]+)"/)[1], paths[0]);
  }
});
