import test from 'node:test';
import assert from 'node:assert/strict';
import { drawingStore } from '../src/storage.ts';

// Controlled event ordering tests the adapter contract, not browser persistence.
async function fixture(run) {
  const previous = globalThis.indexedDB;
  const calls = []; let closed = false; let throwOnAdd = null;
  const tx = {
    error: null,
    objectStore(name) {
      return {
        add(value) { if (throwOnAdd) throw throwOnAdd; calls.push(['add', name, value]); },
        put(...args) { calls.push(['put', name, ...args]); },
      };
    },
    abort() { calls.push(['abort']); },
  };
  globalThis.indexedDB = {
    open() {
      const request = { result: {
        transaction(stores, mode) { calls.push(['transaction', stores, mode]); return tx; },
        close() { closed = true; },
      } };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  try { await run({ tx, calls, closed: () => closed, throwOnAdd: error => { throwOnAdd = error; } }); }
  finally { globalThis.indexedDB = previous; }
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('bulk insert resolves only on transaction completion and never changes active selection', async () => {
  await fixture(async ({ tx, calls, closed }) => {
    const items = [{ id: 'a' }, { id: 'b' }];
    let settled = false;
    const pending = drawingStore.insertMany(items).then(() => { settled = true; });
    await tick();
    assert.equal(settled, false); assert.equal(closed(), false);
    assert.deepEqual(calls, [['transaction', ['works', 'metadata'], 'readwrite'], ['add', 'works', items[0]], ['add', 'works', items[1]]]);
    tx.oncomplete(); await pending;
    assert.equal(closed(), true);
  });
});

test('request error does not release callers or close the database before abort confirms rollback', async () => {
  await fixture(async ({ tx, closed }) => {
    const error = new Error('quota'); let settled = false;
    const pending = drawingStore.insertMany([{ id: 'a' }, { id: 'b' }]).catch(value => { settled = true; return value; });
    await tick();
    tx.error = error;
    tx.onerror?.({ target: tx });
    await tick();
    assert.equal(settled, false); assert.equal(closed(), false);
    tx.onabort();
    assert.equal(await pending, error); assert.equal(closed(), true);
  });
});

test('synchronous write exceptions request abort and preserve the original error after rollback', async () => {
  await fixture(async ({ tx, calls, closed, throwOnAdd }) => {
    const error = new Error('clone failed'); throwOnAdd(error);
    let settled = false;
    const pending = drawingStore.insertMany([{ id: 'a' }]).catch(value => { settled = true; return value; });
    await tick();
    assert.deepEqual(calls.at(-1), ['abort']);
    assert.equal(settled, false); assert.equal(closed(), false);
    tx.onabort();
    assert.equal(await pending, error); assert.equal(closed(), true);
  });
});
