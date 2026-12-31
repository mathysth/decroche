/**
 * Des centaines de clients : on n'en dessine qu'une partie, la suite vient en défilant. Une autre liste repart du
 * haut.
 */
import { ref, watch, type Ref } from 'vue';

import { filters, query, tab } from '../list';

/** `box` : la zone qui défile ; `end` : un repère à poser après la dernière ligne dessinée */
export function useMore(box: Ref<HTMLElement | null>, total: () => number, page: number) {
  const limit = ref(page);
  const end = ref<HTMLElement | null>(null);

  // Relancé quand la liste change ou s'allonge : sur un très grand écran, une page ne suffit pas à le remplir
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
