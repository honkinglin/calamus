import test from 'node:test';
import assert from 'node:assert/strict';
import { createLibraryBackup } from '../src/library-backup.ts';
const document = { schemaVersion: 1, width: 1000, height: 700, strokes: [] };
const json = JSON.stringify(document);
const drawings = [
  { id: 'a', name: 'First', json, updatedAt: 1 },
  { id: 'b', name: 'Deleted', json, updatedAt: 2, deletedAt: 3 },
];
test('library backup includes deleted metadata and the latest unsaved current canvas without mutation', () => {
  const before = structuredClone(drawings);
  const latest = { ...document, strokes: [{ brush: { color: '#000', size: 4, smoothing: 0, stabilizer: 0 }, points: [{ x: 10, y: 20, time: 0, pressure: null }] }] };
  const backup = JSON.parse(createLibraryBackup(drawings, { id: 'a', json: JSON.stringify(latest) }, 42));
  assert.equal(backup.format, 'calamus-library'); assert.equal(backup.version, 1);
  assert.equal(backup.exportedAt, 42); assert.equal(backup.activeId, 'a');
  assert.equal(backup.drawings.length, 2);
  assert.deepEqual(backup.drawings[0].document, latest);
  assert.equal(backup.drawings[0].name, 'First');
  assert.equal(backup.drawings[0].updatedAt, 1);
  assert.equal('deletedAt' in backup.drawings[0], false);
  assert.equal(backup.drawings[1].deletedAt, 3);
  assert.deepEqual(backup.drawings[1].document, document);
  assert.deepEqual(drawings, before);
});
test('backup rejects missing or deleted current drawings and corrupt entries without partial output', () => {
  for (const id of ['missing', 'b']) assert.throws(() => createLibraryBackup(drawings, { id, json }), /missing/);
  assert.throws(() => createLibraryBackup(drawings, { id: 'a', json: '{}' }), /First.*invalid/);
  assert.throws(() => createLibraryBackup([drawings[0], { ...drawings[1], json: 'broken' }], { id: 'a', json }), /Deleted.*invalid/);
});

test('backup parser roundtrips deleted records and rejects invalid bundles before returning entries', async () => {
  const { parseLibraryBackup } = await import('../src/library-backup.ts');
  const text = createLibraryBackup(drawings, { id: 'a', json }, 42);
  assert.deepEqual(parseLibraryBackup(text), drawings);
  for (const mutate of [
    value => { value.version = 2; },
    value => { value.activeId = 'b'; },
    value => { value.drawings[1].id = 'a'; },
    value => { value.drawings[1].document = {}; },
    value => { value.drawings[1].document.width = 500; },
    value => { value.drawings[1].name = ''; },
    value => { value.drawings[1].deletedAt = -1; },
    value => { value.drawings = []; },
    value => { value.drawings = Array(1001).fill(value.drawings[0]); },
  ]) {
    const bundle = JSON.parse(text); mutate(bundle);
    assert.throws(() => parseLibraryBackup(JSON.stringify(bundle)));
  }
});

test('restoring twice adds fresh copies and storage failure never publishes partial in-memory results', async () => {
  const { createLibrary } = await import('../src/library.ts');
  const original = { ...drawings[0], id: 'existing' };
  let fail = false;
  const batches = [];
  const store = {
    read: async () => ({ drawings: [original], activeId: original.id }),
    select: async () => {},
    insertMany: async entries => { if (fail) throw new Error('quota'); batches.push(structuredClone(entries)); },
  };
  const library = createLibrary(store);
  await library.restore(json);
  const text = createLibraryBackup(drawings, { id: 'a', json }, 42);
  assert.equal(await library.importBackup(text), 2);
  assert.equal(await library.importBackup(text), 2);
  assert.equal(library.list().length, 3);
  assert.equal(library.trash().length, 2);
  assert.equal(new Set([...library.list(), ...library.trash()].map(item => item.id)).size, 5);
  assert.deepEqual(library.current(), original);
  assert.equal(batches.length, 2);
  const before = [...library.list(), ...library.trash()];
  fail = true;
  await assert.rejects(library.importBackup(text), /quota/);
  assert.deepEqual([...library.list(), ...library.trash()], before);
  assert.throws(() => library.importBackup('{}'));
  assert.equal(batches.length, 2);
  fail = false;
  assert.equal(await library.importBackup(text), 2);
});

test('export refuses entries that restoration would reject instead of creating unusable backups', () => {
  for (const patch of [
    { id: 'a' }, { id: '' }, { name: ' ' }, { name: 'x'.repeat(81) },
    { updatedAt: -1 }, { updatedAt: Infinity }, { deletedAt: -1 }, { deletedAt: NaN },
    { json: JSON.stringify({ ...document, width: 500 }) },
  ]) {
    assert.throws(() => createLibraryBackup([drawings[0], { ...drawings[1], ...patch }], { id: 'a', json }), /invalid drawing data or metadata/);
  }
  assert.throws(() => createLibraryBackup(drawings, { id: 'a', json: JSON.stringify({ ...document, height: 500 }) }), /invalid drawing data or metadata/);
});

test('accepted export normalizes brush defaults and restores Unicode names and boundary metadata', async () => {
  const { parseLibraryBackup } = await import('../src/library-backup.ts');
  const latest = JSON.stringify({ ...document, strokes: [{ brush: { color: '#1234', size: 3 }, points: [{ x: 1, y: 2, time: 0, pressure: null }] }] });
  const input = [{ ...drawings[0], name: '画'.repeat(80), updatedAt: 0 }, { ...drawings[1], deletedAt: 0 }];
  const exported = createLibraryBackup(input, { id: 'a', json: latest });
  const restored = parseLibraryBackup(exported);
  assert.equal(restored[0].name, input[0].name);
  assert.equal(restored[0].updatedAt, 0);
  assert.equal(restored[1].deletedAt, 0);
  assert.equal(JSON.parse(restored[0].json).strokes[0].brush.smoothing, 0);
  assert.equal(JSON.parse(exported).drawings[0].document.strokes[0].brush.smoothing, 0);
});

test('backup preview counts deleted-at-zero correctly and retains the exact validated snapshot', async () => {
  const { previewLibraryBackup } = await import('../src/library-backup.ts');
  const source = [{ ...drawings[0] }, { ...drawings[1], deletedAt: 0 }];
  const json = createLibraryBackup(source, { id: 'a', json: source[0].json });
  assert.deepEqual(previewLibraryBackup(json), { json, total: 2, available: 1, deleted: 1 });
  assert.throws(() => previewLibraryBackup('{}'));
  const invalid = JSON.parse(json); invalid.drawings[1].document = {};
  assert.throws(() => previewLibraryBackup(JSON.stringify(invalid)));
});
