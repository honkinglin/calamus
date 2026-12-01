import type { Brush, Stroke } from './index.js';
import { validateDocument } from './document.js';

export type ShapeKind = 'line' | 'rectangle' | 'ellipse';
export interface ShapePoint { x: number; y: number }

/** Create a regular stroke, so shapes remain compatible with schema version 1. */
export function createShapeStroke(kind: ShapeKind, start: ShapePoint, end: ShapePoint, brush: Brush): Stroke {
  for (const value of [start.x, start.y, end.x, end.y]) {
    if (!Number.isFinite(value) || Math.abs(value) > 1_000_000) throw new RangeError('Shape coordinates are out of range.');
  }
  const left = Math.min(start.x, end.x), top = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x), height = Math.abs(end.y - start.y);
  let vertices: ShapePoint[];
  if (kind === 'line') {
    if (!width && !height) throw new RangeError('Line endpoints must differ.');
    vertices = [start, end];
  } else if (kind === 'rectangle' || kind === 'ellipse') {
    if (!width || !height) throw new RangeError('Shape width and height must be positive.');
    if (kind === 'rectangle') vertices = [
      { x: left, y: top }, { x: left + width, y: top },
      { x: left + width, y: top + height }, { x: left, y: top + height }, { x: left, y: top },
    ];
    else {
      // A fixed polygon approximation bounds document size and supports every existing exporter.
      vertices = Array.from({ length: 128 }, (_, index) => {
        const angle = index * Math.PI * 2 / 128;
        return { x: left + width / 2 + Math.cos(angle) * width / 2, y: top + height / 2 + Math.sin(angle) * height / 2 };
      });
      vertices.push({ ...vertices[0] });
    }
  } else throw new TypeError('Unsupported shape kind.');
  return validateDocument({ schemaVersion: 1, width: 1000, height: 700, strokes: [{
    brush: { ...brush, smoothing: 0, stabilizer: 0, velocityWidth: false },
    points: vertices.map((point, index) => ({ x: point.x, y: point.y, pressure: null, time: index * 8 })),
  }] }).strokes[0];
}
