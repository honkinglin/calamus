import { useEffect, useRef, useState } from 'react';
import { createShapeStroke, createStrokeGeometry } from '@calamus/core';
import type { Brush, ShapeKind, ShapePoint, Stroke } from '@calamus/core';
import { selectionPoint } from './selection-coordinates';

export function ShapeDrawing({ kind, brush, commit, busy, notify, revision }: {
  revision: number;
  kind: ShapeKind; brush: Brush; commit: (stroke: Stroke) => void;
  busy: (value: boolean) => void; notify: (message: string) => void;
}) {
  const root = useRef<SVGSVGElement>(null);
  const gesture = useRef<{ id: number; start: ShapePoint; brush: Brush } | null>(null);
  const [preview, setPreview] = useState<{ path: string; color: string } | null>(null);
  function cancel() {
    const id = gesture.current?.id;
    gesture.current = null;
    setPreview(null); busy(false);
    if (id !== undefined && root.current?.hasPointerCapture(id)) root.current.releasePointerCapture(id);
  }
  useEffect(() => {
    const hidden = () => { if (document.hidden) cancel(); };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', hidden);
      gesture.current = null; busy(false);
    };
  }, []);
  useEffect(() => { cancel(); }, [revision]);
  function point(x: number, y: number) {
    const bounds = root.current?.getBoundingClientRect();
    return bounds ? selectionPoint(x, y, bounds) : null;
  }
  function shape(end: ShapePoint): Stroke | null {
    const start = gesture.current;
    if (!start) return null;
    if (kind === 'line' ? start.start.x === end.x && start.start.y === end.y : start.start.x === end.x || start.start.y === end.y) return null;
    return createShapeStroke(kind, start.start, end, start.brush);
  }
  return <svg ref={root} className="shape-drawing" viewBox="0 0 1000 700" preserveAspectRatio="none" tabIndex={0}
    role="group" aria-label={`Draw ${kind}. Drag to draw. Escape cancels.`} onBlur={cancel}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
    }}
    onPointerDown={event => {
      event.preventDefault(); event.stopPropagation();
      if (!event.isPrimary || event.button !== 0 || gesture.current) return;
      const start = point(event.clientX, event.clientY);
      if (!start) return;
      event.currentTarget.focus({ preventScroll: true });
      gesture.current = { id: event.pointerId, start, brush: { ...brush } };
      busy(true);
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { cancel(); }
    }}
    onPointerMove={event => {
      if (gesture.current?.id !== event.pointerId) return;
      const end = point(event.clientX, event.clientY);
      if (!end) { cancel(); return; }
      try {
        const stroke = shape(end);
        setPreview(stroke ? { color: stroke.brush.color, path: createStrokeGeometry(stroke).map(polygon => polygon.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') + 'Z').join(' ') } : null);
      } catch (error) { cancel(); notify(error instanceof Error ? error.message : 'Unable to preview shape.'); }
    }}
    onPointerUp={event => {
      if (gesture.current?.id !== event.pointerId) return;
      try {
        const end = point(event.clientX, event.clientY);
        const stroke = end ? shape(end) : null;
        cancel();
        if (stroke) commit(stroke);
      } catch (error) { cancel(); notify(error instanceof Error ? error.message : 'Unable to add shape.'); }
    }}
    onPointerCancel={event => { if (gesture.current?.id === event.pointerId) cancel(); }}
    onLostPointerCapture={event => { if (gesture.current?.id === event.pointerId) cancel(); }}>
    {preview && <path d={preview.path} fill={preview.color} pointerEvents="none" />}
  </svg>;
}
