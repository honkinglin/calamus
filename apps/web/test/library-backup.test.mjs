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
