/** On touch, a card is pushed to one side or the other to decide: right to keep, left to reject */
import { computed, ref } from 'vue';

export type Side = 'left' | 'right';

/** Beyond this, the gesture counts; short of it the card comes back */
const FAR = 96;
/** Before that, we don't yet know whether the finger is scrolling the page or pushing the card */
const UNDECIDED = 8;

/**
 * `decide` returns true if it's decided: the card then leaves from where the finger left it, `reset` prepares the next
 * one
 */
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
  /** What happens if you let go now */
  const aim = computed<Side | null>(() =>
    Math.abs(dx.value) < FAR ? null : dx.value > 0 ? 'right' : 'left',
  );

  const handlers = {
    pointerdown(event: PointerEvent): void {
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      // In a field, the finger moves the cursor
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
