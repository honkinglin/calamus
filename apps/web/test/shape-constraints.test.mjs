import test from 'node:test';
import assert from 'node:assert/strict';
import { constrainShapeEnd } from '../src/shape-constraints.ts';
import { createShapeGesture } from '../src/shape-gesture.ts';
test('square and circle constraints preserve drag quadrant and equalize sides',()=>{
  for(const kind of ['rectangle','ellipse']) for(const dx of [-30,30]) for(const dy of [-10,10]) {
    const result=constrainShapeEnd(kind,{x:100,y:100},{x:100+dx,y:100+dy});
    assert.deepEqual(result,{x:100+dx,y:100+Math.sign(dy)*30});
  }
});
test('line snapping preserves length and uses exact horizontal and vertical axes',()=>{
  assert.deepEqual(constrainShapeEnd('line',{x:0,y:0},{x:10,y:1}),{x:Math.hypot(10,1),y:0});
  assert.deepEqual(constrainShapeEnd('line',{x:0,y:0},{x:1,y:-10}),{x:0,y:-Math.hypot(1,10)});
  const diagonal=constrainShapeEnd('line',{x:0,y:0},{x:-10,y:8});
  assert.equal(diagonal.x,-diagonal.y);
  assert.ok(Math.abs(Math.hypot(diagonal.x,diagonal.y)-Math.hypot(10,8))<1e-12);
});
test('constrained preview and commit match and modifier release restores unconstrained preview',()=>{
  for(const kind of ['line','rectangle','ellipse']) {
    const gesture=createShapeGesture();gesture.begin(1,kind,{x:10,y:20},{color:'#000',size:4},1);
    const end={x:80,y:50};
    const free=gesture.preview(1,end,1);
    const constrained=gesture.preview(1,end,1,true);
    assert.notDeepEqual(constrained,free);
    assert.deepEqual(gesture.preview(1,end,1,false),free);
    assert.deepEqual(gesture.finish(1,end,1,true),constrained);
  }
});
test('zero-length constrained gestures remain no-ops and invalid coordinates fail',()=>{
  for(const kind of ['line','rectangle','ellipse']) {
    const g=createShapeGesture();g.begin(1,kind,{x:0,y:0},{color:'#000',size:4},1);
    assert.equal(g.finish(1,{x:0,y:0},1,true),null);
    assert.throws(()=>constrainShapeEnd(kind,{x:0,y:0},{x:Infinity,y:1}),/finite/);
  }
});
