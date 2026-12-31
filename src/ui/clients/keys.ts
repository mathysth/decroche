/** Raccourcis du clavier : ils se taisent quand on écrit, qu'un menu est ouvert ou qu'une question est posée */
export function isTyping({ target }: Event): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/** Un menu ou une fenêtre attend une réponse */
export const isBusy = (): boolean => !!document.querySelector('.ui-pop, .scrim, dialog[open]');

/** Une touche seule, hors d'un champ, d'un menu ou d'une fenêtre */
export function isShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat || isTyping(event)) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  return !isBusy();
}
