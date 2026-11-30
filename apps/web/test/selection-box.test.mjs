import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionBox, enclosedStrokes, geometryBounds } from '../src/selection-box.ts';
test('marquee normalizes every drag direction', () => {
  for (const [a, b] of [[{x:10,y:20},{x:30,y:40}],[{x:30,y:40},{x:10,y:20}],[{x:10,y:40},{x:30,y:20}]]) {
    assert.deepEqual(selectionBox(a,b), {x:10,y:20,width:20,height:20});
  }
});
test('marquee requires full rendered bounds and preserves additive selection without duplicates', () => {
  const bounds = [{x:1,y:1,width:4,height:4},{x:9,y:9,width:4,height:4},null,{x:0,y:0,width:10,height:10}];
  const box = {x:0,y:0,width:10,height:10};
  assert.deepEqual(enclosedStrokes(bounds,box),[0,3]);
  const base = Object.freeze([1,0]);
  assert.deepEqual(enclosedStrokes(bounds,box,base),[1,0,3]);
  assert.deepEqual(enclosedStrokes(bounds,{...box,width:0}),[]);
  assert.deepEqual(enclosedStrokes(bounds,{...box,height:0},base),[1,0]);
});
test('rendered bounds include all polygons and handle empty geometry', () => {
  assert.equal(geometryBounds([]),null);
  assert.deepEqual(geometryBounds([[{x:-3,y:2},{x:4,y:6}],[{x:8,y:-2}]]),{x:-3,y:-2,width:11,height:8});
});
