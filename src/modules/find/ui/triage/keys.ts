/** Page shortcuts, disabled during typing and while a dialog or menu is open */
import { onMounted, onUnmounted } from 'vue';

import { isShortcut } from '../../../../sdk/ui';

/** `run` returns true when the key was used; a letter arrives in lowercase */
export function useKeys(run: (key: string) => boolean): void {
  function onKey(event: KeyboardEvent): void {
    const { key } = event;
    if (isShortcut(event) && run(key.length === 1 ? key.toLowerCase() : key))
      event.preventDefault();
  }
  onMounted(() => window.addEventListener('keydown', onKey));
  onUnmounted(() => window.removeEventListener('keydown', onKey));
}
