import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePNG } from '../../../packages/core/dist/png.js';
import { createExportController } from '../src/export-controller.ts';

test('SDK encoding timeout releases Web export state and allows a fresh download', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const cancelled of [false, true]) {
    const busy = [], messages = [], downloads = [];
    const controller = createExportController({
      busy: (value, name) => busy.push([value, name]),
      notify: message => messages.push(message),
      download: (blob, name) => downloads.push([blob, name]),
    });
    let complete;
    const canvas = { width: 800, height: 600, toBlob(callback) { complete = callback; } };
    const pending = controller.run(() => encodePNG(canvas), '春日.png');
    if (cancelled) assert.equal(controller.cancel(), true);
    t.mock.timers.tick(29_999);
    await Promise.resolve();
    assert.deepEqual(busy, [[true, '春日.png']]);
    await controller.run(() => assert.fail('must wait for the original encoder'), 'overlap.png');
    t.mock.timers.tick(1);
    await pending;
    assert.deepEqual(busy, [[true, '春日.png'], [false, '春日.png']]);
    assert.equal(canvas.width, 0);
    assert.equal(canvas.height, 0);
    assert.deepEqual(downloads, []);
    assert.equal(messages.at(-1), cancelled
      ? 'PNG download cancelled: 春日.png'
      : 'Unable to export 春日.png: PNG encoding timed out. Try a smaller export.');

    // An old browser callback must not settle or download the new task.
    let retryComplete;
    const retryCanvas = { width: 400, height: 300, toBlob(callback) { retryComplete = callback; } };
    const retry = controller.run(() => encodePNG(retryCanvas), 'retry.png');
    const count = messages.length;
    complete(new Blob(['stale']));
    await Promise.resolve();
    assert.deepEqual(downloads, []);
    assert.equal(messages.length, count);
    assert.deepEqual(busy.at(-1), [true, 'retry.png']);
    const blob = new Blob(['fresh'], { type: 'image/png' });
    retryComplete(blob);
    await retry;
    assert.deepEqual(downloads, [[blob, 'retry.png']]);
    assert.equal(messages.at(-1), 'PNG export ready: retry.png');
    assert.deepEqual(busy.at(-1), [false, 'retry.png']);
    assert.equal(retryCanvas.width, 0);
    t.mock.timers.tick(30_000);
    assert.equal(messages.length, count + 1);
  }
});

test('unmount during SDK encoding suppresses timeout notifications and downloads', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const busy = [], messages = [], downloads = [];
  const controller = createExportController({
    busy: value => busy.push(value), notify: message => messages.push(message),
    download: blob => downloads.push(blob),
  });
  let complete;
  const canvas = { width: 800, height: 600, toBlob(callback) { complete = callback; } };
  const pending = controller.run(() => encodePNG(canvas), 'closed.png');
  controller.dispose();
  t.mock.timers.tick(30_000);
  await pending;
  complete(new Blob(['late']));
  assert.deepEqual(busy, [true]);
  assert.deepEqual(messages, []);
  assert.deepEqual(downloads, []);
  assert.equal(canvas.width, 0);
  assert.equal(canvas.height, 0);
});
