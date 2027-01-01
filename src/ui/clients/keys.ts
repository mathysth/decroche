/** Keyboard shortcuts: they stay silent while typing, when a menu is open or a question is asked */
export function isTyping({ target }: Event): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/** A menu or a dialog is waiting for an answer */
export const isBusy = (): boolean => !!document.querySelector('.ui-pop, .scrim, dialog[open]');

/** A single key, outside a field, a menu or a dialog */
export function isShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat || isTyping(event)) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  return !isBusy();
}
