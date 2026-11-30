export interface SelectionBox { x: number; y: number; width: number; height: number }
export function selectionBox(a: { x: number; y: number }, b: { x: number; y: number }): SelectionBox {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}
/** Only fully enclosed rendered geometry is selected; touching an edge is allowed. */
export function enclosedStrokes(bounds: readonly (SelectionBox | null)[], box: SelectionBox, base: readonly number[] = []): number[] {
  if (box.width <= 0 || box.height <= 0) return [...base];
  const result = new Set(base);
  bounds.forEach((bound, index) => {
    if (bound && bound.x >= box.x && bound.y >= box.y &&
      bound.x + bound.width <= box.x + box.width && bound.y + bound.height <= box.y + box.height) result.add(index);
  });
  return [...result];
}
export function geometryBounds(polygons: readonly (readonly { x: number; y: number }[])[]): SelectionBox | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const polygon of polygons) for (const point of polygon) {
    left = Math.min(left, point.x); top = Math.min(top, point.y);
    right = Math.max(right, point.x); bottom = Math.max(bottom, point.y);
  }
  return Number.isFinite(left) ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}
