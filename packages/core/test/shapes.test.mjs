import test from 'node:test';
import assert from 'node:assert/strict';
import { createShapeStroke, parseDocument, createSVG, createStrokeGeometry } from '../dist/index.js';
const brush = { color: '#477c6c', size: 6, smoothing: 0.8, stabilizer: 10, velocityWidth: true };
test('line copies endpoints and disables freehand filters without changing caller data', () => {
  const start = { x: 10, y: 20 }, end = { x: 50, y: 40 };
  const stroke = createShapeStroke('line', start, end, brush);
  assert.deepEqual(stroke.points.map(({x,y}) => ({x,y})), [start,end]);
  assert.deepEqual(stroke.brush, { ...brush, smoothing: 0, stabilizer: 0, velocityWidth: false });
  stroke.points[0].x = 99; stroke.brush.color = '#000';
  assert.equal(start.x,10); assert.equal(brush.color,'#477c6c');
});
test('rectangles normalize reverse drags and close exactly', () => {
  const a = {x:10,y:20}, b = {x:60,y:80};
  assert.deepEqual(createShapeStroke('rectangle',a,b,brush), createShapeStroke('rectangle',b,a,brush));
  assert.deepEqual(createShapeStroke('rectangle',a,b,brush).points.map(({x,y})=>[x,y]), [[10,20],[60,20],[60,80],[10,80],[10,20]]);
});
test('ellipses have bounded sampling, exact closure and remain inside their bounds', () => {
  const stroke = createShapeStroke('ellipse',{x:-20,y:10},{x:80,y:50},brush);
  assert.equal(stroke.points.length,129);
  const first=stroke.points[0], last=stroke.points.at(-1);
  assert.equal(first.x,last.x); assert.equal(first.y,last.y);
  assert.ok(stroke.points.every((p,i)=>p.x>=-20 && p.x<=80 && p.y>=10 && p.y<=50 && p.time===i*8 && p.pressure===null));
});
test('all shapes roundtrip in existing documents and produce SVG geometry', () => {
  for (const kind of ['line','rectangle','ellipse']) {
    const stroke=createShapeStroke(kind,{x:10,y:20},{x:80,y:90},brush);
    const document={schemaVersion:1,width:1000,height:700,strokes:[stroke]};
    assert.deepEqual(parseDocument(JSON.stringify(document)),document);
    assert.ok(createStrokeGeometry(stroke).length>0);
    assert.match(createSVG([stroke],1000,700),/<path/);
  }
});
test('invalid shapes reject before producing document data', () => {
  for (const kind of ['line','rectangle','ellipse','triangle']) assert.throws(()=>createShapeStroke(kind,{x:0,y:0},{x:0,y:0},brush));
  for (const value of [NaN,Infinity,1000001]) assert.throws(()=>createShapeStroke('line',{x:value,y:0},{x:10,y:10},brush));
  assert.throws(()=>createShapeStroke('ellipse',{x:0,y:0},{x:0,y:10},brush));
  assert.throws(()=>createShapeStroke('line',{x:0,y:0},{x:10,y:10},{...brush,size:-1}));
});
