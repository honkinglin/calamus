type SelectionKey = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'isComposing' | 'defaultPrevented' | 'repeat'>;
export type SelectionCommand = { type: 'remove' } | { type: 'all' } | { type: 'cycle'; direction: number } | { type: 'move'; dx: number; dy: number };
/** Scope this handler to the selection surface, leaving Tab and global shortcuts intact. */
export function selectionCommand(event: SelectionKey): SelectionCommand | undefined {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.repeat) return;
  if (event.ctrlKey || event.metaKey) {
    if (event.key.toLowerCase() === 'a' && !event.shiftKey) return { type: 'all' };
    return;
  }
  if (!event.shiftKey && (event.key === 'Delete' || event.key === 'Backspace')) return { type: 'remove' };
  if (event.key === 'Enter') return { type: 'cycle', direction: event.shiftKey ? -1 : 1 };
  const step = event.shiftKey ? 10 : 1;
  switch (event.key) {
    case 'ArrowLeft': return { type: 'move', dx: -step, dy: 0 };
    case 'ArrowRight': return { type: 'move', dx: step, dy: 0 };
    case 'ArrowUp': return { type: 'move', dx: 0, dy: -step };
    case 'ArrowDown': return { type: 'move', dx: 0, dy: step };
  }
}
export function cycleSelection(current: number | null, count: number, direction: number): number | null {
  if (count <= 0) return null;
  if (current === null || current >= count) return direction > 0 ? 0 : count - 1;
  return (current + direction + count) % count;
}

/** Recognized keys never scroll the paper, even while dragging or held down. */
export function consumeSelectionCommand(
  event: SelectionKey & Pick<KeyboardEvent, 'preventDefault' | 'stopPropagation'>,
  dragging: boolean,
): SelectionCommand | undefined {
  const command = selectionCommand({ ...event, repeat: false });
  if (!command) return;
  event.preventDefault();
  event.stopPropagation();
  return event.repeat || dragging ? undefined : command;
}
