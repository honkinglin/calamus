import { useId, useState } from 'react';
import type { ComponentProps } from 'react';
import { Icon } from './Icon';

/** Visible labels on hover/focus, accessible names even when the hint is hidden. */
export function ToolButton({ label, shortcut, icon, className = '', ...props }:
  Omit<ComponentProps<'button'>, 'children'> & { label: string; shortcut?: string; icon: ComponentProps<typeof Icon>['name'] }) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  return <span className="tool-hint" data-dismissed={dismissed || undefined} data-align={['undo', 'redo', 'trash', 'copy', 'multi'].includes(icon) ? 'end' : undefined}
    onMouseEnter={() => setDismissed(false)} onFocus={() => setDismissed(false)}>
    <button {...props} type="button" className={`tool-icon ${className}`} aria-label={label} aria-describedby={id}
      onKeyDown={event => {
        if (event.key === 'Escape') { setDismissed(true); event.stopPropagation(); }
        props.onKeyDown?.(event);
      }}>
      <Icon name={icon} />
    </button>
    <span id={id} role="tooltip" className="tool-tooltip">{label}{shortcut && <kbd>{shortcut}</kbd>}</span>
  </span>;
}
