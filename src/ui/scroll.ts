import { CALM_QUERY } from './viewport';

/** Smooth scrolling, or instant for anyone who turned off animations on their device */
export const scrollMotion = (): ScrollBehavior =>
  window.matchMedia(CALM_QUERY).matches ? 'auto' : 'smooth';

/**
 * Scrolls the area containing `el` (its closest parent with overflow auto or scroll) to it. Never scrollIntoView: it
 * also scrolls `.main` and `.shell` (overflow clip or hidden), which shifts the whole app upward and leaves a gap at
 * the bottom (see router.ts). `start`: at the top, minus scroll-margin-top (16 px by default); `center`: in the middle
 * of the area; `nearest`: the minimum for it to be fully on screen, immediately (keyboard selection in a list).
 */
export function revealInScrollArea(
  el: HTMLElement | null | undefined,
  block: 'start' | 'center' | 'nearest' = 'start',
): void {
  let box = el?.parentElement ?? null;
  while (box && !['auto', 'scroll'].includes(getComputedStyle(box).overflowY))
    box = box.parentElement;
  if (!el || !box) return;
  if (block === 'nearest') {
    const style = getComputedStyle(el);
    const [inner, outer] = [el.getBoundingClientRect(), box.getBoundingClientRect()];
    const above = inner.top - (parseFloat(style.scrollMarginTop) || 0) - outer.top;
    const below = inner.bottom + (parseFloat(style.scrollMarginBottom) || 0) - outer.bottom;
    if (above < 0 || below > 0) box.scrollBy({ top: above < 0 ? above : Math.min(above, below) });
    return;
  }
  const offset = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  const top =
    block === 'center'
      ? offset - (box.clientHeight - el.offsetHeight) / 2
      : offset - (parseFloat(getComputedStyle(el).scrollMarginTop) || 16);
  box.scrollTo({ top: Math.max(top, 0), behavior: scrollMotion() });
}
