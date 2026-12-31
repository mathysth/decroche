/** Raccourcis de la page, coupés pendant une saisie et tant qu'une fenêtre ou un menu est ouvert */
import { onMounted, onUnmounted } from 'vue';

import { isShortcut } from '../../../../sdk/ui';

/** `run` rend vrai quand la touche a servi ; une lettre arrive en minuscule */
export function useKeys(run: (key: string) => boolean): void {
  function onKey(event: KeyboardEvent): void {
    const { key } = event;
    if (isShortcut(event) && run(key.length === 1 ? key.toLowerCase() : key))
      event.preventDefault();
  }
  onMounted(() => window.addEventListener('keydown', onKey));
  onUnmounted(() => window.removeEventListener('keydown', onKey));
}
