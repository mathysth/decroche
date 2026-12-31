/** Au doigt, une carte se pousse d'un côté ou de l'autre pour décider : à droite on garde, à gauche on écarte */
import { computed, ref } from 'vue';

export type Side = 'left' | 'right';

/** Au-delà, le geste compte ; en deçà la carte revient */
const FAR = 96;
/** Avant, on ne sait pas encore si le doigt fait défiler la page ou pousse la carte */
const UNDECIDED = 8;

/** `decide` rend vrai si c'est décidé : la carte part alors de là où le doigt l'a laissée, `reset` prépare la suivante */
export function useSwipe(decide: (side: Side) => boolean) {
  const dx = ref(0);
  const pushing = ref(false);
  let start: { x: number; y: number } | null = null;

  function release(): void {
    start = null;
    pushing.value = false;
  }
  function reset(): void {
    release();
    dx.value = 0;
  }
  /** Ce qui se passe si on lâche maintenant */
  const aim = computed<Side | null>(() =>
    Math.abs(dx.value) < FAR ? null : dx.value > 0 ? 'right' : 'left',
  );

  const handlers = {
    pointerdown(event: PointerEvent): void {
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      // Dans un champ, le doigt déplace le curseur
      if ((event.target as HTMLElement).closest('input, textarea')) return;
      start = { x: event.clientX, y: event.clientY };
    },
    pointermove(event: PointerEvent): void {
      if (!start || !event.isPrimary) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (!pushing.value) {
        if (Math.max(Math.abs(x), Math.abs(y)) < UNDECIDED) return;
        if (Math.abs(y) > Math.abs(x)) return release();
        pushing.value = true;
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      }
      dx.value = x;
    },
    pointerup(): void {
      if (aim.value && decide(aim.value)) release();
      else reset();
    },
    pointercancel: reset,
  };

  return { dx, pushing, aim, handlers, reset };
}
