import test from 'node:test';
import assert from 'node:assert/strict';
import { createExportController } from '../src/export-controller.ts';
function setup(download) {
  const busy=[], messages=[], files=[];
  const controller=createExportController({busy:value=>busy.push(value),notify:value=>messages.push(value),download:download??((blob,name)=>files.push([blob,name]))});
  return {controller,busy,messages,files};
}
test('PNG export blocks overlapping calls and retains the requested filename',async()=>{
  const s=setup();let resolve;
  const blob=new Blob(['test']);
  const first=s.controller.run(()=>new Promise(done=>resolve=done),'first.png');
  await s.controller.run(()=>{assert.fail('duplicate render');},'second.png');
  resolve(blob);await first;
  assert.deepEqual(s.files,[[blob,'first.png']]);assert.deepEqual(s.busy,[true,false]);
  await s.controller.run(async()=>blob,'third.png');assert.equal(s.files.length,2);
});
test('disposed exporters ignore pending success or failure and future requests',async()=>{
  for(const fail of [false,true]) {
    const s=setup();let settle;
    const pending=s.controller.run(()=>new Promise((resolve,reject)=>settle=fail?reject:resolve),'test.png');
    s.controller.dispose();settle(fail?new Error('late'):new Blob());await pending;
    await s.controller.run(()=>{assert.fail('disposed render');},'later.png');
    assert.deepEqual(s.files,[]);assert.deepEqual(s.messages,[]);assert.deepEqual(s.busy,[true]);
  }
});
test('render and download errors clear busy state and allow retry',async()=>{
  let failDownload=true;
  const s=setup(()=>{if(failDownload)throw new Error('download failed');});
  await s.controller.run(()=>{throw new Error('render failed');},'a.png');
  await s.controller.run(async()=>new Blob(),'a.png');
  failDownload=false;await s.controller.run(async()=>new Blob(),'a.png');
  assert.deepEqual(s.busy,[true,false,true,false,true,false]);
  assert.deepEqual(s.messages,['render failed','download failed','PNG export ready.']);
});
