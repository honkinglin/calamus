import { parseDocument } from '@calamus/core';
import type { Drawing } from './library';

/** Capture the library without changing selection, history or local storage. */
export function createLibraryBackup(drawings: readonly Drawing[], current: { id: string; json: string }, exportedAt = Date.now()): string {
  if (!drawings.some(drawing => drawing.id === current.id && drawing.deletedAt === undefined)) {
    throw new Error('The current drawing is missing from the library.');
  }
  const entries = drawings.map(drawing => {
    try {
      return {
        id: drawing.id, name: drawing.name, updatedAt: drawing.updatedAt,
        ...(drawing.deletedAt === undefined ? {} : { deletedAt: drawing.deletedAt }),
        document: parseDocument(drawing.id === current.id ? current.json : drawing.json),
      };
    } catch {
      throw new Error(`Unable to back up “${drawing.name}”: invalid drawing data. Export was cancelled.`);
    }
  });
  return JSON.stringify({ format: 'calamus-library', version: 1, exportedAt, activeId: current.id, drawings: entries });
}
