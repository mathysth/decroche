/** Gabarit commun à toute l'application : navigation, liste, contenu */
import { computed, ref, shallowReactive, type InjectionKey, type Ref } from 'vue';

import { isAdmin } from '../session';

/** Recherche partout (⌘K) */
export const paletteOpen = ref(false);
/** Module dont le panneau est ouvert à droite de la page (`panel`, modules/types.ts) */
export const openedPanel = ref<string | null>(null);
export function openPanel(id: string): void {
  openedPanel.value = id;
}
/** « Ajouter un client », demandé depuis ⌘K : la fenêtre s'ouvre où qu'on soit (App.vue) */
export const addingClient = ref(false);

/** Point d'ancrage du bouton de panneau, dans les outils de la navigation principale. */
export const PANEL_CONTROL: InjectionKey<Readonly<Ref<HTMLElement | null>>> =
  Symbol('panel control');

/* ---- Contenu ouvert par-dessus sa liste (téléphone) ---------------------------------------------------------------- */
const panes = shallowReactive(new Set<symbol>());
/** La navigation du bas se cache : le contenu prend tout l'écran, avec un retour */
export const paneOpen = computed(() => panes.size > 0);
export function setPane(id: symbol, open: boolean): void {
  if (open) panes.add(id);
  else panes.delete(id);
}

/* ---- Sections : une liste de pages à gauche, la page à droite (Ventes, Réglages) ------------------------------------- */
export interface SectionEntry {
  to: string;
  label: string;
  /** Une phrase courte sous le nom, seulement si le nom ne suffit pas */
  hint?: string;
  count?: () => number | null;
  /** Réservée aux administrateurs */
  adminOnly?: boolean;
  /** Autres mots qui mènent à cette page dans la recherche ⌘K */
  words?: string;
}
export interface SectionGroup {
  title?: string;
  items: SectionEntry[];
}
export const visibleGroups = (groups: SectionGroup[]): SectionGroup[] =>
  groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.adminOnly || isAdmin.value),
    }))
    .filter((group) => group.items.length);

/** Section qui entoure une page : son nom et son adresse, pour le retour sur téléphone */
export interface Section {
  title: string;
  root: string;
}
export const SECTION: InjectionKey<Section> = Symbol('section');
