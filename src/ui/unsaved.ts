/** Leaving a page with unsaved text: we ask first, and so does the browser if the tab is closed */
import { onBeforeUnmount, onMounted } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';

import { tr } from '../shared/i18n';
import { confirmAction } from './feedback';

export function useUnsaved(dirty: () => boolean): void {
  const guard = (): true | Promise<boolean> =>
    !dirty() ||
    confirmAction({
      title: tr('Quitter sans enregistrer ?'),
      message: tr('Ce que tu viens d’écrire sera perdu.'),
      confirmLabel: tr('Quitter'),
      danger: true,
    });
  onBeforeRouteLeave(guard);
  onBeforeRouteUpdate(guard);

  const onClose = (event: BeforeUnloadEvent): void => {
    if (dirty()) event.preventDefault();
  };
  onMounted(() => window.addEventListener('beforeunload', onClose));
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onClose));
}
