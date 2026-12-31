/** Quitter une page avec du texte pas enregistré : on demande avant, et le navigateur aussi si on ferme l'onglet */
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
