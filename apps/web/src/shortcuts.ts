export type Shortcut = 'undo' | 'redo' | 'pen' | 'eraser' | 'hand' | 'save';
type Key = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'isComposing' | 'repeat' | 'defaultPrevented'>;

export function shortcutFor(event: Key): Shortcut | undefined {
  if (event.defaultPrevented || event.isComposing || event.altKey) return;
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
    if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) return 'redo';
    if (key === 's' && !event.shiftKey) return 'save';
    return;
  }
  if (!event.shiftKey) return ({b:'pen',e:'eraser',h:'hand'} as const)[key as 'b'|'e'|'h'];
}

/** Consume recognized keys even on repeat, without repeating their action. */
export function consumeShortcut(event: Key & Pick<KeyboardEvent, 'preventDefault'>): Shortcut | undefined {
  const command = shortcutFor(event);
  if (!command) return;
  event.preventDefault();
  return event.repeat ? undefined : command;
}

/** Replay keys belong only to the focused canvas, never to surrounding controls. */
export function consumeReplayShortcut(
  event: Key & Pick<KeyboardEvent, 'preventDefault'>,
  active: boolean,
  canvasFocused: boolean,
): 'toggle' | 'stop' | undefined {
  if (!active || !canvasFocused || event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const command = event.key === ' ' ? 'toggle' : event.key === 'Escape' ? 'stop' : undefined;
  if (!command) return;
  event.preventDefault();
  return event.repeat ? undefined : command;
}
