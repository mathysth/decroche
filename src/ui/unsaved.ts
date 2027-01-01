/** Leaving a page that would lose something: we ask first, and so does the browser if the tab is closed */
import { onBeforeUnmount, onMounted, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';

import { tr } from '../shared/i18n';
import { confirmAction } from './feedback';

/** `losing`: whether leaving now would lose something; `words`: what the dialog says */
export function useLeaveGuard(
  losing: () => boolean,
  words: () => { title: string; message: string; confirmLabel: string; cancelLabel?: string },
): void {
  const guard = (): true | Promise<boolean> =>
    !losing() || confirmAction({ ...words(), danger: true });
  onBeforeRouteLeave(guard);
  onBeforeRouteUpdate(guard);

  const onClose = (event: BeforeUnloadEvent): void => {
    if (losing()) event.preventDefault();
  };
  onMounted(() => window.addEventListener('beforeunload', onClose));
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onClose));
}

export const useUnsaved = (dirty: () => boolean): void =>
  useLeaveGuard(dirty, () => ({
    title: tr('Leave without saving?'),
    message: tr('What you’ve just written will be lost.'),
    confirmLabel: tr('Leave'),
  }));

/** For what goes on from page to page: only closing the tab would stop it, so only the browser asks */
export function holdTab(busy: () => boolean): void {
  const onClose = (event: BeforeUnloadEvent): void => event.preventDefault();
  watch(busy, (on) => {
    if (on) window.addEventListener('beforeunload', onClose);
    else window.removeEventListener('beforeunload', onClose);
  });
}
