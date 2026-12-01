import type { ShapeKind, ShapePoint } from '@calamus/core';

/** Constrain in logical canvas coordinates, independent of viewport zoom. */
export function constrainShapeEnd(kind: ShapeKind, start: ShapePoint, end: ShapePoint): ShapePoint {
  const dx = end.x - start.x, dy = end.y - start.y;
  if (![start.x, start.y, end.x, end.y, dx, dy].every(Number.isFinite)) throw new RangeError('Shape coordinates must be finite.');
  if (kind !== 'line') {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: start.x + (dx < 0 ? -size : size), y: start.y + (dy < 0 ? -size : size) };
  }
  const diagonal = Math.SQRT1_2;
  const directions = [[1, 0], [diagonal, diagonal], [0, 1], [-diagonal, diagonal], [-1, 0], [-diagonal, -diagonal], [0, -1], [diagonal, -diagonal]];
  const direction = directions[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
  const length = Math.hypot(dx, dy);
  return { x: start.x + direction[0] * length, y: start.y + direction[1] * length };
}
