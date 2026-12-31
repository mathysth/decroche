/**
 * Glisser sur le tableau des espaces : une page d'un espace à l'autre, ou un espace devant un autre. Rien ne bouge avant
 * de lâcher : un trait dit où ça ira. Au clavier, les flèches de la poignée font la même chose.
 *
 * Une liste porte `data-list` (un espace, `spaces` pour leur rangée, `out` pour la liste de tout), une ligne `data-key`.
 */
import { nextTick, onScopeDispose, reactive, type Ref } from 'vue';

/** Ce qu'on tient. `from` : l'espace d'où il part, `out` depuis la liste de tout */
export interface Held {
  kind: 'page' | 'space';
  key: string;
  from: string;
}
export interface Place {
  list: string;
  /** Devant cette ligne ; null : à la fin */
  before: string | null;
}

/** Avant ce chemin, c'est un clic qui tremble */
const STEP = 5;
/** Bord d'une zone où elle défile toute seule */
const EDGE = 48;

const keysIn = (list: Element) =>
  [...list.children].flatMap((row) => (row as HTMLElement).dataset.key ?? []);
const px = (box: { left: number; top: number; width: number; height: number }) =>
  Object.fromEntries(Object.entries(box).map(([name, value]) => [name, `${value}px`]));

/** La liste sous le doigt ; sur l'en-tête d'un espace, la sienne */
function listAt(x: number, y: number): HTMLElement | null {
  for (const element of document.elementsFromPoint(x, y)) {
    const list = element.closest<HTMLElement>('[data-list]');
    if (list?.dataset.list !== 'spaces') {
      if (list) return list;
      continue;
    }
    const column = element.closest('[data-list="spaces"] > [data-key]');
    return column?.querySelector<HTMLElement>('[data-list]') ?? null;
  }
  return null;
}

export function useBoard(
  root: Ref<HTMLElement | null>,
  {
    drop,
    moved,
  }: { drop: (held: Held, place: Place) => void; moved: (held: Held, place: Place) => void },
) {
  const drag = reactive({
    held: null as Held | null,
    x: 0,
    y: 0,
    /** Le trait, ou le cadre d'une liste entière */
    mark: null as { style: Record<string, string>; frame: boolean } | null,
  });

  /* ---- Glisser ---- */
  let place: Place | null = null;
  let frame = 0;
  let stop: (() => void) | null = null;

  function aim(held: Held): void {
    place = null;
    drag.mark = null;
    const list =
      held.kind === 'space'
        ? root.value?.querySelector<HTMLElement>('[data-list="spaces"]')
        : listAt(drag.x, drag.y);
    if (!list || !root.value?.contains(list)) return;
    const id = list.dataset.list!;
    const { left, top, width, height } = list.getBoundingClientRect();
    if (id === 'out') {
      if (held.from === 'out') return;
      place = { list: id, before: null };
      drag.mark = { frame: true, style: px({ left, top, width, height }) };
      return;
    }
    const rows = [...list.children].filter(
      (row): row is HTMLElement => !!(row as HTMLElement).dataset.key,
    );
    if (!rows.length) {
      place = { list: id, before: null };
      drag.mark = { frame: true, style: px({ left, top, width, height }) };
      return;
    }
    const across = held.kind === 'space';
    const next = rows.find((row) => {
      const box = row.getBoundingClientRect();
      return across ? drag.x < box.left + box.width / 2 : drag.y < box.top + box.height / 2;
    });
    const box = (next ?? rows.at(-1)!).getBoundingClientRect();
    drag.mark = {
      frame: false,
      style: across
        ? px({
            left: next ? box.left - 7 : box.right + 5,
            top: box.top + 6,
            width: 2,
            height: box.height - 12,
          })
        : px({
            left: box.left + 6,
            top: (next ? box.top : box.bottom) - 1,
            width: box.width - 12,
            height: 2,
          }),
    };
    let before = next?.dataset.key ?? null;
    // Posée devant elle-même : devant la suivante
    if (before === held.key) before = rows[rows.indexOf(next!) + 1]?.dataset.key ?? null;
    place = { list: id, before };
  }

  function grab(event: PointerEvent, held: Held): void {
    if (event.button !== 0 || stop) return;
    event.preventDefault();
    const [x, y] = [event.clientX, event.clientY];
    const handle = event.currentTarget as HTMLElement;
    const column = handle.closest<HTMLElement>('.scroll');
    const row = handle.closest<HTMLElement>('[data-list="spaces"]');

    const scroll = () => {
      const was = `${column?.scrollTop} ${row?.scrollLeft}`;
      if (column) {
        const { top, bottom } = column.getBoundingClientRect();
        if (drag.y < top + EDGE) column.scrollTop -= 7;
        else if (drag.y > bottom - EDGE) column.scrollTop += 7;
      }
      if (row) {
        const { left, right } = row.getBoundingClientRect();
        if (drag.x < left + EDGE) row.scrollLeft -= 9;
        else if (drag.x > right - EDGE) row.scrollLeft += 9;
      }
      if (was !== `${column?.scrollTop} ${row?.scrollLeft}`) aim(held);
      frame = requestAnimationFrame(scroll);
    };
    const move = (next: PointerEvent) => {
      drag.x = next.clientX;
      drag.y = next.clientY;
      if (!drag.held) {
        if (Math.hypot(drag.x - x, drag.y - y) < STEP) return;
        drag.held = held;
        frame = requestAnimationFrame(scroll);
      }
      aim(held);
    };
    const up = () => {
      const target = drag.held && place;
      stop?.();
      if (target) drop(held, target);
    };
    const cancel = () => stop?.();
    const key = (next: KeyboardEvent) => {
      if (next.key !== 'Escape' || !drag.held) return;
      next.stopPropagation();
      cancel();
    };
    // Sur le document : la ligne peut quitter l'écran pendant qu'on la tient
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key, true);
    stop = () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key, true);
      Object.assign(drag, { held: null, mark: null });
      place = null;
      stop = null;
    };
  }
  onScopeDispose(() => stop?.());

  /* ---- Clavier ---- */
  /** ↑ ↓ dans son espace, ← → dans celui d'à côté ; un espace, ← → */
  async function nudge(event: KeyboardEvent, held: Held): Promise<void> {
    const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!by || drag.held || held.from === 'out') return;
    event.preventDefault();
    const own = root.value!.querySelector(`[data-list="${held.from}"]`)!;
    const rows = keysIn(own);
    const at = rows.indexOf(held.key);
    let target: Place | null = null;
    if (held.kind === 'space' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (rows[at + by] === undefined) return;
      target = { list: held.from, before: (by < 0 ? rows[at - 1] : rows[at + 2]) ?? null };
    } else {
      const lists = [...root.value!.querySelectorAll('[data-list="spaces"] [data-list]')];
      if (by < 0) lists.reverse();
      // Elle y est déjà : le suivant
      const next = lists
        .slice(lists.indexOf(own) + 1)
        .find((list) => !keysIn(list).includes(held.key));
      if (!next) return;
      target = { list: (next as HTMLElement).dataset.list!, before: keysIn(next)[at] ?? null };
    }
    drop(held, target);
    await nextTick();
    root.value
      ?.querySelector<HTMLElement>(
        `[data-list="${target.list}"] > [data-key="${CSS.escape(held.key)}"] [data-grip]`,
      )
      ?.focus();
    moved(held, target);
  }

  return { drag, grab, nudge };
}
