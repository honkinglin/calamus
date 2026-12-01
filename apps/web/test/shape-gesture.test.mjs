import test from 'node:test';
import assert from 'node:assert/strict';
import { createShapeGesture } from '../src/shape-gesture.ts';
const brush={color:'#000',size:4};
const start={x:10,y:20}, end={x:80,y:90};
test('shape gesture snapshots inputs, previews without ending and commits only once',()=>{
  const g=createShapeGesture(); const input={...start}, style={...brush};
  assert.equal(g.begin(1,'rectangle',input,style,5),true);
  input.x=500; style.color='#fff';
  assert.equal(g.begin(2,'line',start,brush,5),false);
  const preview=g.preview(1,end,5);
  assert.equal(preview.points[0].x,10); assert.equal(preview.brush.color,'#000');
  assert.equal(g.pointerId,1);
  assert.deepEqual(g.finish(1,end,5),preview);
  assert.equal(g.pointerId,null); assert.equal(g.finish(1,end,5),null);
});
test('unrelated pointer cannot preview or finish the active gesture',()=>{
  const g=createShapeGesture();g.begin(1,'line',start,brush,5);
  assert.equal(g.preview(2,end,5),null); assert.equal(g.finish(2,end,5),null);
  assert.equal(g.pointerId,1); assert.ok(g.finish(1,end,5));
});
test('cancel and revision changes prevent stale shape commits',()=>{
  const g=createShapeGesture();g.begin(1,'line',start,brush,5);
  assert.equal(g.cancel(),1);assert.equal(g.cancel(),null);assert.equal(g.finish(1,end,5),null);
  g.begin(2,'ellipse',start,brush,5);
  assert.equal(g.preview(2,end,6),null);assert.equal(g.finish(2,end,6),null);assert.equal(g.pointerId,null);
});
test('degenerate, missing and invalid endpoints never leave an active finishing gesture',()=>{
  for(const kind of ['line','rectangle','ellipse']) {
    const g=createShapeGesture();g.begin(1,kind,start,brush,5);
    assert.equal(g.finish(1,start,5),null);assert.equal(g.pointerId,null);
    g.begin(1,kind,start,brush,5);assert.equal(g.finish(1,null,5),null);
    g.begin(1,kind,start,brush,5);assert.throws(()=>g.finish(1,{x:Infinity,y:50},5));assert.equal(g.pointerId,null);
  }
});

test('persistent constraints apply without Shift and survive modifier release', () => {
  for (const kind of ['line', 'rectangle', 'ellipse']) {
    const locked = createShapeGesture();
    const shifted = createShapeGesture();
    const end = { x: 90, y: 50 };
    locked.begin(1, kind, start, brush, 5, true);
    shifted.begin(1, kind, start, brush, 5);
    const expected = shifted.preview(1, end, 5, true);
    assert.deepEqual(locked.preview(1, end, 5), expected);
    assert.deepEqual(locked.preview(1, end, 5, true), expected);
    assert.deepEqual(locked.preview(1, end, 5, false), expected);
    assert.deepEqual(locked.finish(1, end, 5), expected);
    locked.begin(2, kind, start, brush, 5, false);
    assert.deepEqual(locked.finish(2, end, 5), shifted.finish(1, end, 5));
  }
});
