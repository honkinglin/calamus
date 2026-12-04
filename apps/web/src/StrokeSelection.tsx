import { ToolButton } from './ToolButton';
import { retainedSelection } from './selection-retention';
import type { PendingSelection } from './selection-retention';
import { selectionBox, enclosedStrokes, geometryBounds } from './selection-box';
import type { SelectionBox } from './selection-box';
import { createPortal } from 'react-dom';
import { selectStroke, selectionLabel } from './selection-set';
import { consumeSelectionCommand, cycleSelection } from './selection-keys';
import { selectionPoint, ownsSelectionPointer } from './selection-coordinates';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createStrokeGeometry } from 'calamus';
import type { Stroke } from 'calamus';

/** SVG hit regions follow the same filled geometry as the canvas renderer. */
export function StrokeSelection({ strokes, revision, move, remove, duplicate, notify, busy, actionsTarget }: {
  strokes: Stroke[];
  revision: number;
  actionsTarget: HTMLDivElement | null;
  busy: (value: boolean) => void;
  duplicate: (indices: number[]) => number | null;
  remove: (indices: number[]) => void;
  move: (indices: number[], dx: number, dy: number) => number | null;
  notify: (message: string) => void;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [additive, setAdditive] = useState(false);
  const [marquee, setMarquee] = useState<SelectionBox | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const retainSelection = useRef<PendingSelection | null>(null);
  const root = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: number; box: boolean; indices: number[]; x: number; y: number } | null>(null);
  const geometry = useMemo(() => strokes.map(createStrokeGeometry), [strokes]);
  const bounds = useMemo(() => geometry.map(geometryBounds), [geometry]);
  const paths = useMemo(() => geometry.map(polygons => polygons.map(polygon =>
    polygon.map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`).join(' ') + 'Z').join(' ')), [geometry]);
  function cancel() {
    const id = drag.current?.id;
    drag.current = null;
    setMarquee(null);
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
  useEffect(() => {
    cancel();
    setSelected(retainedSelection(retainSelection.current, revision, strokes.length));
    retainSelection.current = null;
  }, [strokes, revision]);
  function removeSelected() {
    if (!selected.length || drag.current) return;
    retainSelection.current = null;
    try { remove(selected); }
    catch (error) { notify(error instanceof Error ? error.message : 'Unable to delete strokes.'); }
    root.current?.focus({ preventScroll: true });
  }
  function point(clientX: number, clientY: number) {
    const bounds = root.current?.getBoundingClientRect();
    return bounds ? selectionPoint(clientX, clientY, bounds) : null;
  }
  return <>{actionsTarget && createPortal(<div className="selection-actions" role="group" aria-label="Selection actions" onPointerDown={event => event.stopPropagation()}>
    <span role="status">{selected.length} selected</span>
    <ToolButton label="Select all" icon="select" disabled={!strokes.length} onClick={() => { cancel(); setSelected(strokes.map((_, index) => index)); root.current?.focus({ preventScroll: true }); }} />
    <ToolButton label="Clear selection" icon="close" disabled={!selected.length} onClick={() => { cancel(); setSelected([]); root.current?.focus({ preventScroll: true }); }} />
    <ToolButton label="Duplicate selected" icon="copy" disabled={!selected.length} onClick={() => {
      if (drag.current) return;
      retainSelection.current = null;
      try {
        const edited = duplicate(selected);
        if (edited !== null) retainSelection.current = { revision: edited, indices: selected.map((_, index) => strokes.length + index) };
      }
      catch (error) {
        retainSelection.current = null;
        notify(error instanceof Error ? error.message : 'Unable to duplicate strokes.');
      }
      root.current?.focus({ preventScroll: true });
    }} />
    <ToolButton label="Delete selected" icon="trash" disabled={!selected.length} onClick={removeSelected} />
    <ToolButton label="Multiple selection" icon="multi" aria-pressed={additive} onClick={() => { cancel(); setAdditive(value => !value); }} />
  </div>, actionsTarget)}<svg ref={root} className="stroke-selection" viewBox="0 0 1000 700" preserveAspectRatio="none"
    tabIndex={0} role="group" aria-label={`Stroke selection. ${selectionLabel(selected, strokes.length)} Control or Command A selects all. Shift click toggles strokes. Enter selects next, Shift Enter previous. Arrow keys move, Shift moves ten units. Delete removes selected strokes. Escape cancels.`}
    onBlur={cancel}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); setSelected([]); return; }
      const command = consumeSelectionCommand({
        key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey,
        altKey: event.altKey, shiftKey: event.shiftKey,
        isComposing: event.nativeEvent.isComposing,
        defaultPrevented: event.defaultPrevented, repeat: event.repeat,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      }, drag.current !== null);
      if (!command) return;
      if (command.type === 'remove') {
        removeSelected();
      } else if (command.type === 'all') {
        setSelected(strokes.map((_, index) => index));
      } else if (command.type === 'cycle') {
        const next = cycleSelection(selected.at(-1) ?? null, strokes.length, command.direction);
        setSelected(next === null ? [] : [next]);

      } else if (selected.length > 0) {
        retainSelection.current = null;
        try {
          const edited = move(selected, command.dx, command.dy);
          if (edited !== null) retainSelection.current = { revision: edited, indices: selected };
        }
        catch (error) {
          retainSelection.current = null;
          notify(error instanceof Error ? error.message : 'Unable to move stroke.');
        }
      }
    }}
    onPointerDown={event => {
      event.stopPropagation(); event.preventDefault();
      if (!event.isPrimary || event.button !== 0 || drag.current) return;
      event.currentTarget.focus({ preventScroll: true });
      const index = (event.target as SVGElement).getAttribute('data-stroke');
      const origin = point(event.clientX, event.clientY);
      if (!origin) return;
      if (index === null) {
        drag.current = { id: event.pointerId, box: true, indices: event.shiftKey || additive ? selected : [], ...origin };
        setMarquee(selectionBox(origin, origin));
        busy(true);
        try { event.currentTarget.setPointerCapture(event.pointerId); }
        catch { cancel(); }
        return;
      }
      const selectedIndex = Number(index);
      const indices = selectStroke(selected, selectedIndex, event.shiftKey || additive);
      setSelected(indices);
      if (event.shiftKey || additive) return;
      busy(true);
      drag.current = { id: event.pointerId, box: false, indices, ...origin };
      try { event.currentTarget.setPointerCapture(event.pointerId); }
      catch { cancel(); }
    }}
    onPointerMove={event => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId) return;
      const current = point(event.clientX, event.clientY);
      if (!current) { cancel(); return; }
      if (start.box) setMarquee(selectionBox(start, current));
      else setOffset({ x: current.x - start.x, y: current.y - start.y });
    }}
    onPointerUp={event => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId) return;
      const current = point(event.clientX, event.clientY);
      cancel();
      if (!current) return;
      if (start.box) {
        setSelected(enclosedStrokes(bounds, selectionBox(start, current), start.indices));
        return;
      }
      const dx = current.x - start.x, dy = current.y - start.y;
      if (dx === 0 && dy === 0) return;
      retainSelection.current = null;
      try {
        const edited = move(start.indices, dx, dy);
        if (edited !== null) retainSelection.current = { revision: edited, indices: start.indices };
      }
      catch (error) {
        retainSelection.current = null;
        notify(error instanceof Error ? error.message : 'Unable to move stroke.');
      }
    }} onPointerCancel={event => {
      if (ownsSelectionPointer(drag.current, event.pointerId)) cancel();
    }} onLostPointerCapture={event => {
      if (ownsSelectionPointer(drag.current, event.pointerId)) cancel();
    }}>
    {paths.map((path, index) => <path key={index} data-stroke={index} d={path}
      fill={selected.includes(index) ? 'rgba(71, 124, 108, 0.22)' : 'transparent'}
      stroke={selected.includes(index) ? '#477c6c' : 'none'} strokeWidth={2} vectorEffect="non-scaling-stroke"
      transform={selected.includes(index) ? `translate(${offset.x} ${offset.y})` : undefined} />)}
    {marquee && <rect x={marquee.x} y={marquee.y} width={marquee.width} height={marquee.height}
      fill="rgba(71, 124, 108, 0.12)" stroke="#477c6c" strokeWidth={1.5} strokeDasharray="5 4"
      vectorEffect="non-scaling-stroke" pointerEvents="none" />}
  </svg></>;
}
