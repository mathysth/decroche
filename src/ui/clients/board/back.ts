/** De retour d'une conversation, le clavier reprend sur le client qu'on vient de fermer, là où on l'a laissé */
import { nextTick, watch, type Ref } from 'vue';
import { useRoute } from 'vue-router';

/** `box` : la zone où chaque client porte `data-lead` */
export function useBack(box: Ref<HTMLElement | null>): void {
  const route = useRoute();
  watch(
    () => Number(route.params.id),
    async (opened, closed) => {
      if (opened || !closed) return;
      await nextTick();
      box.value
        ?.querySelector<HTMLElement>(`[data-lead="${closed}"] a`)
        ?.focus({ preventScroll: true });
    },
  );
}
