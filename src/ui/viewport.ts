/**
 * Shared screen width: views adapt their layout in CSS; this module is only for behavior. Breakpoints aligned with the
 * @media of styles/app.css.
 */
import { onScopeDispose, ref, type Ref } from 'vue';

/** One column at a time: navigation at the bottom, list, then content full screen */
export const PHONE_QUERY = '(max-width: 860px)';
/** Touch screen: no hover, a long press replaces it */
export const TOUCH_QUERY = '(hover: none)';
/** Device setting: no motion. CSS handles it on its own (app.css), except for a scroll started in code. */
export const CALM_QUERY = '(prefers-reduced-motion: reduce)';

export function useMediaQuery(query: string): Ref<boolean> {
  const list = typeof window === 'undefined' ? null : window.matchMedia(query);
  const matches = ref(list?.matches ?? false);
  const update = (event: MediaQueryListEvent) => (matches.value = event.matches);
  list?.addEventListener('change', update);
  onScopeDispose(() => list?.removeEventListener('change', update));
  return matches;
}
