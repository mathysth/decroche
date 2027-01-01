/**
 * Reorder a list by its rows' handles: with a finger, a mouse, or the keyboard arrows. The list moves immediately;
 * saving follows, and a refusal restores the previous order.
 */
import { computed, nextTick, onScopeDispose, ref, type Ref } from 'vue';

/** `key` takes position `to` */
export function moved(keys: readonly string[], key: string, to: number): string[] {
  const others = keys.filter((other) => other !== key);
  others.splice(to, 0, key);
  return others;
}

/** Position of `from` when the finger is at `y`: a row gives up its place once its middle is passed */
export function placeAt(middles: readonly number[], from: number, y: number): number {
  let to = from;
  while (to + 1 < middles.length && y > middles[to + 1]!) to += 1;
  while (to > 0 && y < middles[to - 1]!) to -= 1;
  return to;
}

/** Edge of the scrolling area where the list advances on its own while dragging */
const EDGE = 56;

export function useReorder(
  keys: () => string[],
  /** The list; each row carries its key in `data-key` */
  list: Ref<HTMLElement | null>,
  /** Returns false if the order was not saved */
  save: (keys: string[]) => Promise<boolean>,
) {
  const draft = ref<string[] | null>(null);
  const order = computed(() => draft.value ?? keys());
  const dragging = ref<string | null>(null);

  const rowOf = (key: string) =>
    list.value?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`) ?? null;

  async function commit(): Promise<void> {
    const next = draft.value;
    if (next && next.join() !== keys().join()) await save(next);
    // In the meantime, another arrow may have changed the order: that one will save
    if (draft.value === next) draft.value = null;
  }

  /* ---- Dragging --- */
  let y = 0;
  let frame = 0;

  function follow(): void {
    const box = list.value;
    const key = dragging.value;
    if (!box || !key) return;
    const area = box.closest<HTMLElement>('.scroll');
    if (area) {
      const { top, bottom } = area.getBoundingClientRect();
      if (y < top + EDGE) area.scrollTop -= 8;
      else if (y > bottom - EDGE) area.scrollTop += 8;
    }
    const rows = order.value.map(rowOf);
    const middles = rows.map((row) => (row ? row.offsetTop + row.offsetHeight / 2 : 0));
    const from = order.value.indexOf(key);
    const to = placeAt(middles, from, y - box.getBoundingClientRect().top + box.offsetTop);
    if (to !== from) draft.value = moved(order.value, key, to);
    frame = requestAnimationFrame(follow);
  }
  const onMove = (event: PointerEvent) => (y = event.clientY);
  function release(): void {
    cancelAnimationFrame(frame);
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', drop);
    document.removeEventListener('pointercancel', cancel);
    dragging.value = null;
  }
  function drop(): void {
    release();
    void commit();
  }
  function cancel(): void {
    release();
    draft.value = null;
  }
  /** Listens on the document: the row changes position in the page, the handle cannot keep hold of the finger */
  function grab(event: PointerEvent, key: string): void {
    if (event.button !== 0 || dragging.value) return;
    event.preventDefault();
    y = event.clientY;
    dragging.value = key;
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', drop);
    document.addEventListener('pointercancel', cancel);
    frame = requestAnimationFrame(follow);
  }

  /* ---- Keyboard --- */
  let later: number | undefined;
  async function nudge(event: KeyboardEvent, key: string): Promise<void> {
    if (event.key === 'Escape' && dragging.value) return cancel();
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    const to = order.value.indexOf(key) + by;
    if (to < 0 || to >= order.value.length) return;
    draft.value = moved(order.value, key, to);
    window.clearTimeout(later);
    later = window.setTimeout(() => void commit(), 700);
    // The row changed position in the page: it lost focus
    await nextTick();
    rowOf(key)?.querySelector<HTMLElement>('[data-grip]')?.focus();
  }

  onScopeDispose(() => {
    release();
    window.clearTimeout(later);
    if (draft.value) void commit();
  });

  return { order, dragging, grab, nudge };
}
