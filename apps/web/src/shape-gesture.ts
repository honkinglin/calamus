import { constrainShapeEnd } from './shape-constraints.ts';
import { createShapeStroke } from '@calamus/core';
import type { Brush, ShapeKind, ShapePoint, Stroke } from '@calamus/core';

export function createShapeGesture() {
  let active: { id: number; kind: ShapeKind; start: ShapePoint; brush: Brush; revision: number; constrained: boolean } | null = null;
  function build(gesture: NonNullable<typeof active>, end: ShapePoint, revision: number, constrained = false): Stroke | null {
    if (gesture.revision !== revision) return null;
    const { start, kind, brush } = gesture;
    if (constrained || gesture.constrained) end = constrainShapeEnd(kind, start, end);
    if (kind === 'line' ? start.x === end.x && start.y === end.y : start.x === end.x || start.y === end.y) return null;
    return createShapeStroke(kind, start, end, brush);
  }
  return {
    get pointerId() { return active?.id ?? null; },
    begin(id: number, kind: ShapeKind, start: ShapePoint, brush: Brush, revision: number, constrained = false): boolean {
      if (active) return false;
      active = { id, kind, start: { ...start }, brush: { ...brush }, revision, constrained };
      return true;
    },
    preview(id: number, end: ShapePoint, revision: number, constrained = false): Stroke | null {
      return active?.id === id ? build(active, end, revision, constrained) : null;
    },
    finish(id: number, end: ShapePoint | null, revision: number, constrained = false): Stroke | null {
      if (!active || active.id !== id) return null;
      const completed = active;
      active = null;
      return end ? build(completed, end, revision, constrained) : null;
    },
    cancel(): number | null {
      const id = active?.id ?? null;
      active = null;
      return id;
    },
  };
}
