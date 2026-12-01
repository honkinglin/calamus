export interface PendingSelection { revision: number; indices: number[] }
/** Retain only the selection belonging to the exact edit that produced this document. */
export function retainedSelection(pending: PendingSelection | null, revision: number, count: number): number[] {
  if (!pending || pending.revision !== revision) return [];
  return pending.indices.every(index => Number.isInteger(index) && index >= 0 && index < count)
    ? [...new Set(pending.indices)] : [];
}
