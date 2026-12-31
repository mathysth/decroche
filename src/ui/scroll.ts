import { CALM_QUERY } from './viewport';

/** Défilement doux, ou immédiat pour qui a coupé les animations de son appareil */
export const scrollMotion = (): ScrollBehavior =>
  window.matchMedia(CALM_QUERY).matches ? 'auto' : 'smooth';

/**
 * Fait défiler la zone qui contient `el` (son plus proche parent en overflow auto ou scroll) jusqu'à lui.
 * Jamais scrollIntoView : il fait aussi défiler `.main` et `.shell` (overflow clip ou hidden), ce qui décale toute
 * l'application vers le haut et laisse un vide en bas (voir router.ts).
 * `start` : en haut, moins scroll-margin-top (16 px par défaut) ; `center` : au milieu de la zone ; `nearest` : du
 * minimum pour qu'il soit en entier à l'écran, tout de suite (choix au clavier dans une liste).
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
