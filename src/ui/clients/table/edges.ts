/**
 * What the table hides on each side: a rule then separates the columns that stay put, the name and the phone button,
 * from those passing underneath.
 */
import { ref, watch, type Ref } from 'vue';

/** `box`: the scrolling area; `measure`: call it when it scrolls */
export function useEdges(box: Ref<HTMLElement | null>) {
  const left = ref(false);
  const right = ref(false);
  function measure(): void {
    if (!box.value) return;
    const { scrollLeft, clientWidth, scrollWidth } = box.value;
    left.value = scrollLeft > 0;
    // One pixel of margin: a zoomed screen counts in half pixels
    right.value = scrollLeft + clientWidth < scrollWidth - 1;
  }
  // One more column, a smaller window: what overflows changes without scrolling
  watch(box, (element, _before, onCleanup) => {
    if (!element) return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    watcher.observe(element.firstElementChild!);
    onCleanup(() => watcher.disconnect());
  });
  return { left, right, measure };
}
