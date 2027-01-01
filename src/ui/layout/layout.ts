/** Template shared by the whole application: navigation, list, content */
import {
  computed,
  onScopeDispose,
  ref,
  shallowReactive,
  shallowRef,
  watch,
  type InjectionKey,
  type Ref,
} from 'vue';

import { isAdmin } from '../session';

/** Search everywhere (⌘K) */
export const paletteOpen = ref(false);
/** Module whose panel is open to the right of the page (`panel`, modules/types.ts) */
export const openedPanel = ref<string | null>(null);
export function openPanel(id: string): void {
  openedPanel.value = id;
}
/** “Add a client”, asked from ⌘K: the dialog opens wherever you are (App.vue) */
export const addingClient = ref(false);

/** Where a page puts the button that collapses its list, among the menu tools; nothing on phones */
export const panelControl = shallowRef<HTMLElement | null>(null);

/* ---- Content open over its list (phone) ---------------------------------------------------------------------------- */
const panes = shallowReactive(new Set<symbol>());
/** The bottom navigation hides: the content takes the whole screen, with a back button */
export const paneOpen = computed(() => panes.size > 0);
export function setPane(id: symbol, open: boolean): void {
  if (open) panes.add(id);
  else panes.delete(id);
}
export function usePane(open: () => boolean): void {
  const id = Symbol('pane');
  watch(open, (value) => setPane(id, value), { immediate: true });
  onScopeDispose(() => setPane(id, false));
}

/** The list on the left of a page: its width, and whether collapsed, kept in this browser */
export function useSplit(name: string): { width: Ref<number>; collapsed: Ref<boolean> } {
  const key = `decroche.split.${name}`;
  const width = ref(Number(localStorage.getItem(`${key}.width`)) || 320);
  const collapsed = ref(localStorage.getItem(`${key}.collapsed`) === 'true');
  watch(width, (value) => localStorage.setItem(`${key}.width`, String(value)));
  watch(collapsed, (value) => localStorage.setItem(`${key}.collapsed`, String(value)));
  return { width, collapsed };
}

/* ---- Sections: a list of pages on the left, the page on the right (Settings) --------------------------------- */
export interface SectionEntry {
  to: string;
  label: string;
  /** A short sentence under the name, only if the name isn't enough */
  hint?: string;
  count?: () => number | null;
  /** Reserved for administrators */
  adminOnly?: boolean;
  /** Other words that lead to this page in the ⌘K search */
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

/** Section surrounding a page: its name and address, for the back button on phones */
export interface Section {
  title: string;
  root: string;
}
export const SECTION: InjectionKey<Section> = Symbol('section');
