/** Back from a conversation, the keyboard resumes on the client just closed, where it was left */
import { nextTick, watch, type Ref } from 'vue';
import { useRoute } from 'vue-router';

/** `box`: the area where each client carries `data-lead` */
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
