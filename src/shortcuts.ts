/** Leave native editing, activation and slider keys to the focused control. */
export function ownsShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.altKey) return true;
  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (
    target.closest('dialog, input, textarea, select, [contenteditable="true"]')
  )
    return true;
  if (event.code === "Space")
    return !!target.closest(
      'button, a[href], summary, [role="button"], [role="slider"]',
    );
  return event.key.startsWith("Arrow") && !!target.closest('[role="slider"]');
}

export function historyShortcut(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey)) return;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && event.ctrlKey && !event.shiftKey) return "redo";
}
