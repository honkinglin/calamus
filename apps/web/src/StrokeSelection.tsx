import { selectionPoint, ownsSelectionPointer } from './selection-coordinates';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createStrokeGeometry } from '@calamus/core';
import type { Stroke } from '@calamus/core';

/** SVG hit regions follow the same filled geometry as the canvas renderer. */
export function StrokeSelection({ strokes, move, notify, busy }: {
  strokes: Stroke[];
  busy: (value: boolean) => void;
  move: (index: number, dx: number, dy: number) => void;
  notify: (message: string) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const root = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: number; index: number; x: number; y: number } | null>(null);
  const paths = useMemo(() => strokes.map(stroke => createStrokeGeometry(stroke).map(polygon =>
    polygon.map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`).join(' ') + 'Z').join(' ')), [strokes]);
  function cancel() {
    const id = drag.current?.id;
    drag.current = null;
    busy(false);
    setOffset({ x: 0, y: 0 });
    if (id !== undefined && root.current?.hasPointerCapture(id)) root.current.releasePointerCapture(id);
  }
  useEffect(() => {
    const hidden = () => { if (document.hidden) cancel(); };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      busy(false);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);
  useEffect(() => { cancel(); setSelected(null); }, [strokes]);
  function point(clientX: number, clientY: number) {
    const bounds = root.current?.getBoundingClientRect();
    return bounds ? selectionPoint(clientX, clientY, bounds) : null;
  }
  return <svg ref={root} className="stroke-selection" viewBox="0 0 1000 700" preserveAspectRatio="none"
    tabIndex={0} role="group" aria-label="Stroke selection. Drag a stroke to move it. Escape cancels."
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); setSelected(null); }
    }}
    onPointerDown={event => {
      event.stopPropagation(); event.preventDefault();
      if (!event.isPrimary || event.button !== 0 || drag.current) return;
      event.currentTarget.focus({ preventScroll: true });
      const index = (event.target as SVGElement).getAttribute('data-stroke');
      if (index === null) { setSelected(null); return; }
      const origin = point(event.clientX, event.clientY);
      if (!origin) return;
      const selectedIndex = Number(index);
      setSelected(selectedIndex);
      busy(true);
      drag.current = { id: event.pointerId, index: selectedIndex, ...origin };
      try { event.currentTarget.setPointerCapture(event.pointerId); }
      catch { cancel(); }
    }}
    onPointerMove={event => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId) return;
      const current = point(event.clientX, event.clientY);
      if (!current) { cancel(); return; }
      setOffset({ x: current.x - start.x, y: current.y - start.y });
    }}
    onPointerUp={event => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId) return;
      const current = point(event.clientX, event.clientY);
      cancel();
      if (!current) return;
      try { move(start.index, current.x - start.x, current.y - start.y); }
      catch (error) { notify(error instanceof Error ? error.message : 'Unable to move stroke.'); }
    }} onPointerCancel={event => {
      if (ownsSelectionPointer(drag.current, event.pointerId)) cancel();
    }} onLostPointerCapture={event => {
      if (ownsSelectionPointer(drag.current, event.pointerId)) cancel();
    }}>
    {paths.map((path, index) => <path key={index} data-stroke={index} d={path}
      fill={selected === index ? 'rgba(71, 124, 108, 0.22)' : 'transparent'}
      stroke={selected === index ? '#477c6c' : 'none'} strokeWidth={2} vectorEffect="non-scaling-stroke"
      transform={selected === index ? `translate(${offset.x} ${offset.y})` : undefined} />)}
  </svg>;
}
