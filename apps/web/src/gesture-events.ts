/** Observe gesture endings outside the viewport and return complete cleanup. */
export function watchGestureEnd(
  windowTarget: EventTarget,
  documentTarget: EventTarget & { readonly hidden: boolean },
  finish: (pointerId: number) => void,
  cancel: () => void,
): () => void {
  const capture = { capture: true };
  const end = (event: Event) => finish((event as PointerEvent).pointerId);
  const hidden = () => { if (documentTarget.hidden) cancel(); };
  windowTarget.addEventListener('blur', cancel);
  windowTarget.addEventListener('pointerup', end, capture);
  windowTarget.addEventListener('pointercancel', end, capture);
  documentTarget.addEventListener('visibilitychange', hidden);
  return () => {
    windowTarget.removeEventListener('blur', cancel);
    windowTarget.removeEventListener('pointerup', end, capture);
    windowTarget.removeEventListener('pointercancel', end, capture);
    documentTarget.removeEventListener('visibilitychange', hidden);
  };
}
