/**
 * Changer l'ordre d'une liste par la poignée de ses lignes : au doigt, à la souris, ou avec les flèches du clavier. La
 * liste bouge tout de suite ; l'enregistrement suit, et un refus remet l'ordre d'avant.
 */
import { computed, nextTick, onScopeDispose, ref, type Ref } from 'vue';

/** `key` prend la place `to` */
export function moved(keys: readonly string[], key: string, to: number): string[] {
  const others = keys.filter((other) => other !== key);
  others.splice(to, 0, key);
  return others;
}

/** Place de `from` quand le doigt est à `y` : une ligne cède la sienne une fois son milieu dépassé */
export function placeAt(middles: readonly number[], from: number, y: number): number {
  let to = from;
  while (to + 1 < middles.length && y > middles[to + 1]!) to += 1;
  while (to > 0 && y < middles[to - 1]!) to -= 1;
  return to;
}

/** Bord de la zone qui défile où la liste avance toute seule pendant qu'on glisse */
const EDGE = 56;

export function useReorder(
  keys: () => string[],
  /** La liste ; chaque ligne porte sa clé dans `data-key` */
  list: Ref<HTMLElement | null>,
  /** Rend faux si l'ordre n'a pas été enregistré */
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
    // Entre-temps, une autre flèche a pu changer l'ordre : c'est elle qui enregistrera
    if (draft.value === next) draft.value = null;
  }

  /* ---- Glisser ---- */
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
  /** Écoute sur le document : la ligne change de place dans la page, la poignée ne peut pas garder le doigt */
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

  /* ---- Clavier ---- */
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
    // La ligne a changé de place dans la page : elle a perdu le focus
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
