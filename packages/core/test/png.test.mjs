import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePNG } from '../dist/png.js';
test('PNG encoding settles once and releases canvas and timer on every exit',async()=>{
  const originalSet=globalThis.setTimeout, originalClear=globalThis.clearTimeout;
  const timers=new Map();let next=0;
  globalThis.setTimeout=(callback,delay)=>{assert.equal(delay,30000);timers.set(++next,callback);return next;};
  globalThis.clearTimeout=id=>timers.delete(id);
  try {
    for(const mode of ['success','null','throw','timeout']) {
      let callback;
      const failure=new Error('encoder failed');
      const canvas={width:1000,height:700,toBlob(done,type){
        assert.equal(type,'image/png');callback=done;
        if(mode==='throw')throw failure;
      }};
      const result=encodePNG(canvas);
      const blob=new Blob(['png']);
      if(mode==='success') {callback(blob);assert.equal(await result,blob);}
      else {
        const rejected=assert.rejects(result,mode==='throw'?error=>error===failure:mode==='null'?/Unable to encode/:/timed out/);
        if(mode==='null')callback(null);
        if(mode==='timeout')[...timers.values()][0]();
        await rejected;
      }
      assert.equal(canvas.width,0);assert.equal(canvas.height,0);assert.equal(timers.size,0);
      // Late or duplicate callbacks must not touch a canvas repurposed by its owner.
      canvas.width=10;callback(blob);callback(null);assert.equal(canvas.width,10);
    }
  } finally {globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;}
});
test('synchronous encoding callback also cleans up correctly',async()=>{
  const blob=new Blob(['png']);
  const canvas={width:10,height:10,toBlob(done){done(blob);}};
  assert.equal(await encodePNG(canvas),blob);
  assert.equal(canvas.width,0);assert.equal(canvas.height,0);
});
