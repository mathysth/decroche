/**
 * Hundreds of clients: only part of them is drawn, the rest comes on scroll. Another list starts again from the top.
 */
import { ref, watch, type Ref } from 'vue';

import { filters, query, tab } from '../list';

/** `box`: the scrolling area; `end`: a marker to place after the last drawn row */
export function useMore(box: Ref<HTMLElement | null>, total: () => number, page: number) {
  const limit = ref(page);
  const end = ref<HTMLElement | null>(null);

  // Rerun when the list changes or grows: on a very large screen, one page isn't enough to fill it
  watch(
    [end, limit, total],
    ([element], _before, onCleanup) => {
      if (!element || limit.value >= total()) return;
      const watcher = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting) limit.value += page;
        },
        { root: box.value, rootMargin: '600px' },
      );
      watcher.observe(element);
      onCleanup(() => watcher.disconnect());
    },
    { flush: 'post' },
  );

  watch([tab, query, filters], () => {
    limit.value = page;
    box.value?.scrollTo({ top: 0 });
  });

  return { limit, end };
}
