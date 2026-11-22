import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadBlob } from '../src/download.ts';
test('download URL is revoked after handoff even when clicking fails',()=>{
  const saved=new Map(['document','setTimeout'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  const create=URL.createObjectURL,revoke=URL.revokeObjectURL;
  try {
    for(const fails of [false,true]) {
      let cleanup;const revoked=[];
      const link={click(){if(fails)throw new Error('blocked');}};
      globalThis.document={createElement:tag=>{assert.equal(tag,'a');return link;}};
      globalThis.setTimeout=(callback,delay)=>{assert.equal(delay,1000);cleanup=callback;return 1;};
      URL.createObjectURL=()=> 'blob:test';URL.revokeObjectURL=url=>revoked.push(url);
      if(fails)assert.throws(()=>downloadBlob(new Blob(),'drawing.png'),/blocked/);
      else downloadBlob(new Blob(),'drawing.png');
      assert.equal(link.href,'blob:test');assert.equal(link.download,'drawing.png');
      assert.deepEqual(revoked,[]);cleanup();assert.deepEqual(revoked,['blob:test']);
    }
  } finally {
    URL.createObjectURL=create;URL.revokeObjectURL=revoke;
    for(const [name,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
  }
});
