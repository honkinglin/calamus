/** Map client coordinates through the current zoomed/scrolled paper rectangle. */
export function selectionPoint(clientX: number, clientY: number, bounds: {
  left: number; top: number; width: number; height: number;
}): { x: number; y: number } | null {
  if (![clientX, clientY, bounds.left, bounds.top, bounds.width, bounds.height].every(Number.isFinite)
      || bounds.width <= 0 || bounds.height <= 0) return null;
  const x = (clientX - bounds.left) * (1000 / bounds.width);
  const y = (clientY - bounds.top) * (700 / bounds.height);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Ignore cancellation events from a different pointer. */
export function ownsSelectionPointer(active: { id: number } | null, pointerId: number): boolean {
  return active !== null && active.id === pointerId;
}
