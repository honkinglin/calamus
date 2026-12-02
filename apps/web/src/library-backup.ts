import { parseDocument } from '@calamus/core';
import type { Drawing } from './library';

function validateBackupEntry(entry: unknown, ids: Set<string>) {
  if (!entry || typeof entry !== 'object') throw new Error('Invalid backup entry.');
  const item = entry as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
      typeof item.name !== 'string' || !item.name.trim() || item.name.length > 80 ||
      typeof item.updatedAt !== 'number' || !Number.isFinite(item.updatedAt) || item.updatedAt < 0 ||
      (item.deletedAt !== undefined && (typeof item.deletedAt !== 'number' || !Number.isFinite(item.deletedAt) || item.deletedAt < 0))) {
    throw new Error('Invalid or duplicate drawing metadata in backup.');
  }
  ids.add(item.id);
  const document = parseDocument(JSON.stringify(item.document));
  if (document.width !== 1000 || document.height !== 700) throw new Error(`Unsupported dimensions in “${item.name}”.`);
  return { id: item.id, name: item.name, updatedAt: item.updatedAt,
    ...(item.deletedAt === undefined ? {} : { deletedAt: item.deletedAt as number }), document };
}

/** Capture the library without changing selection, history or local storage. */
export function createLibraryBackup(drawings: readonly Drawing[], current: { id: string; json: string }, exportedAt = Date.now()): string {
  if (drawings.length > 1000) throw new Error('Library backup supports at most 1000 drawings.');
  if (!drawings.some(drawing => drawing.id === current.id && drawing.deletedAt === undefined)) {
    throw new Error('The current drawing is missing from the library.');
  }
  const ids = new Set<string>();
  const entries = drawings.map(drawing => {
    try {
      const entry = {
        id: drawing.id, name: drawing.name, updatedAt: drawing.updatedAt,
        ...(drawing.deletedAt === undefined ? {} : { deletedAt: drawing.deletedAt }),
        document: JSON.parse(drawing.id === current.id ? current.json : drawing.json),
      };
      return validateBackupEntry(entry, ids);
    } catch {
      throw new Error(`Unable to back up “${drawing.name}”: invalid drawing data or metadata. Export was cancelled.`);
    }
  });
  const json = JSON.stringify({ format: 'calamus-library', version: 1, exportedAt, activeId: current.id, drawings: entries });
  if (new TextEncoder().encode(json).byteLength > MAX_BACKUP_BYTES) throw new Error('Library backup exceeds 50 MB.');
  return json;
}

export const MAX_BACKUP_BYTES = 50_000_000;

/** Validate the entire bundle before any storage write is allowed. */
export function parseLibraryBackup(json: string): Drawing[] {
  if (json.length > MAX_BACKUP_BYTES || new TextEncoder().encode(json).byteLength > MAX_BACKUP_BYTES) {
    throw new Error('Library backup exceeds 50 MB.');
  }
  const bundle = JSON.parse(json);
  if (!bundle || bundle.format !== 'calamus-library' || bundle.version !== 1 ||
      !Array.isArray(bundle.drawings) || bundle.drawings.length === 0 || bundle.drawings.length > 1000) {
    throw new Error('Unsupported library backup. Expected version 1 with 1–1000 drawings.');
  }
  const ids = new Set<string>();
  const entries = bundle.drawings.map((entry: unknown): Drawing => {
    const { document, ...metadata } = validateBackupEntry(entry, ids);
    return { ...metadata, json: JSON.stringify(document) };
  });
  if (!entries.some((item: Drawing) => item.id === bundle.activeId && item.deletedAt === undefined)) {
    throw new Error('Backup active drawing is missing or deleted.');
  }
  return entries;
}

/** Preview counts use the same validation as the eventual import. */
export function previewLibraryBackup(json: string) {
  const drawings = parseLibraryBackup(json);
  const deleted = drawings.filter(drawing => drawing.deletedAt !== undefined).length;
  return { json, total: drawings.length, available: drawings.length - deleted, deleted };
}
