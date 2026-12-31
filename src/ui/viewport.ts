/**
 * Largeur d'écran partagée : les vues adaptent leur mise en page en CSS ; ce module ne sert qu'au
 * comportement. Seuils alignés sur les @media de styles/app.css.
 */
import { onScopeDispose, ref, type Ref } from 'vue';

/** Une colonne à la fois : navigation en bas, liste, puis contenu en plein écran */
export const PHONE_QUERY = '(max-width: 860px)';
/** Écran tactile : pas de survol, un appui long le remplace */
export const TOUCH_QUERY = '(hover: none)';
/** Réglage de l'appareil : pas de mouvement. Le CSS s'en charge seul (app.css), sauf pour un défilement lancé en code. */
export const CALM_QUERY = '(prefers-reduced-motion: reduce)';

export function useMediaQuery(query: string): Ref<boolean> {
  const list = typeof window === 'undefined' ? null : window.matchMedia(query);
  const matches = ref(list?.matches ?? false);
  const update = (event: MediaQueryListEvent) => (matches.value = event.matches);
  list?.addEventListener('change', update);
  onScopeDispose(() => list?.removeEventListener('change', update));
  return matches;
}
