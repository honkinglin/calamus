import { createShapeGesture } from './shape-gesture';
import { useEffect, useRef, useState } from 'react';
import { createStrokeGeometry } from '@calamus/core';
import type { Brush, ShapeKind, ShapePoint, Stroke } from '@calamus/core';
import { selectionPoint } from './selection-coordinates';

export function ShapeDrawing({ kind, brush, commit, busy, notify, revision, constrained }: {
  revision: number;
  constrained: boolean;
  kind: ShapeKind; brush: Brush; commit: (stroke: Stroke) => void;
  busy: (value: boolean) => void; notify: (message: string) => void;
}) {
  const root = useRef<SVGSVGElement>(null);
  const lastPoint = useRef<ShapePoint | null>(null);
  const gesture = useRef(createShapeGesture());
  const [preview, setPreview] = useState<{ path: string; color: string } | null>(null);
  function cancel() {
    const id = gesture.current.cancel();
    lastPoint.current = null;
    setPreview(null); busy(false);
    if (id !== null && root.current?.hasPointerCapture(id)) root.current.releasePointerCapture(id);
  }
  useEffect(() => {
    const hidden = () => { if (document.hidden) cancel(); };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', hidden);
      gesture.current.cancel(); busy(false);
    };
  }, []);
  useEffect(() => { cancel(); }, [revision]);
  function point(x: number, y: number) {
    const bounds = root.current?.getBoundingClientRect();
    return bounds ? selectionPoint(x, y, bounds) : null;
  }
  function updatePreview(end: ShapePoint, constrained: boolean) {
    const id = gesture.current.pointerId;
    if (id === null) return;
    try {
      const stroke = gesture.current.preview(id, end, revision, constrained);
      setPreview(stroke ? { color: stroke.brush.color, path: createStrokeGeometry(stroke).map(polygon => polygon.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') + 'Z').join(' ') } : null);
    } catch (error) { cancel(); notify(error instanceof Error ? error.message : 'Unable to preview shape.'); }
  }
  return <svg ref={root} className="shape-drawing" viewBox="0 0 1000 700" preserveAspectRatio="none" tabIndex={0}
    role="group" aria-label={`Draw ${kind}. Drag to draw. ${constrained ? 'Shape constraint enabled.' : 'Hold Shift to constrain proportions or angle.'} Escape cancels.`} onBlur={cancel}
    onKeyDown={event => {
      if (event.key === 'Shift' && lastPoint.current) updatePreview(lastPoint.current, true);
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
    }}
    onKeyUp={event => { if (event.key === 'Shift' && lastPoint.current) updatePreview(lastPoint.current, false); }}
    onPointerDown={event => {
      event.preventDefault(); event.stopPropagation();
      if (!event.isPrimary || event.button !== 0 || gesture.current.pointerId !== null) return;
      const start = point(event.clientX, event.clientY);
      if (!start) return;
      event.currentTarget.focus({ preventScroll: true });
      lastPoint.current = start;
      gesture.current.begin(event.pointerId, kind, start, brush, revision, constrained);
      busy(true);
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { cancel(); }
    }}
    onPointerMove={event => {
      if (gesture.current.pointerId !== event.pointerId) return;
      const end = point(event.clientX, event.clientY);
      if (!end) { cancel(); return; }
      lastPoint.current = end;
      updatePreview(end, event.shiftKey);
    }}
    onPointerUp={event => {
      if (gesture.current.pointerId !== event.pointerId) return;
      try {
        const end = point(event.clientX, event.clientY);
        const stroke = gesture.current.finish(event.pointerId, end, revision, event.shiftKey);
        cancel();
        if (stroke) commit(stroke);
      } catch (error) { cancel(); notify(error instanceof Error ? error.message : 'Unable to add shape.'); }
    }}
    onPointerCancel={event => { if (gesture.current.pointerId === event.pointerId) cancel(); }}
    onLostPointerCapture={event => { if (gesture.current.pointerId === event.pointerId) cancel(); }}>
    {preview && <path d={preview.path} fill={preview.color} pointerEvents="none" />}
  </svg>;
}
