/**
 * Ce que le tableau cache de chaque côté : un trait sépare alors les colonnes restées en place, le nom et le
 * combiné, de celles qui passent dessous.
 */
import { ref, watch, type Ref } from 'vue';

/** `box` : la zone qui défile ; `measure` : à appeler quand elle défile */
export function useEdges(box: Ref<HTMLElement | null>) {
  const left = ref(false);
  const right = ref(false);
  function measure(): void {
    if (!box.value) return;
    const { scrollLeft, clientWidth, scrollWidth } = box.value;
    left.value = scrollLeft > 0;
    // Un pixel de marge : un écran agrandi compte en demi-pixels
    right.value = scrollLeft + clientWidth < scrollWidth - 1;
  }
  // Une colonne de plus, une fenêtre plus petite : ce qui dépasse change sans qu'on défile
  watch(box, (element, _before, onCleanup) => {
    if (!element) return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    watcher.observe(element.firstElementChild!);
    onCleanup(() => watcher.disconnect());
  });
  return { left, right, measure };
}
