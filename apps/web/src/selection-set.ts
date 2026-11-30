/** Shift toggles membership; grabbing an already-selected stroke keeps the group. */
export function selectStroke(current: readonly number[], index: number, additive: boolean): number[] {
  if (additive) return current.includes(index) ? current.filter(value => value !== index) : [...current, index];
  return current.includes(index) ? [...current] : [index];
}
export function selectionLabel(selected: readonly number[], total: number): string {
  return selected.length === 0 ? 'No stroke selected.' : selected.length === 1
    ? `Stroke ${selected[0] + 1} of ${total} selected.` : `${selected.length} of ${total} strokes selected.`;
}
