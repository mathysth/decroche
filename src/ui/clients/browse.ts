/**
 * Passer d'une fiche à l'autre sans revenir à la liste : la liste du moment, figée quand on ouvre un client. Changer son
 * statut peut le sortir du filtre, on garde quand même sa place. Pendant une série d'appels, c'est la série qu'on suit.
 */
import { computed, ref, watch } from 'vue';

import type { LeadSummary } from '../../shared/types';
import { leads } from '../leads';
import {
  display,
  everyone,
  filters,
  flat,
  listed,
  listTitle,
  query,
  searching,
  sort,
  sorted,
  tab,
  viewId,
} from './list';
import { run, runDone } from './run';

interface Browse {
  /** De quelle liste elle vient : une autre liste, et on repart d'elle */
  key: string;
  title: string;
  ids: number[];
  /** Le dernier client ouvert */
  at: number;
}

const KEY = 'decroche.browse';
function read(): Browse | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Browse | null;
    return Array.isArray(saved?.ids) && typeof saved.key === 'string' ? saved : null;
  } catch {
    return null;
  }
}
/** Propre à cet onglet du navigateur : deux onglets peuvent suivre deux listes */
const browse = ref<Browse | null>(read());
watch(browse, (value) => sessionStorage.setItem(KEY, JSON.stringify(value)));

export const listKey = computed(() =>
  JSON.stringify([tab.value, query.value.trim(), filters.value, viewId.value, display.value]),
);
/** La liste ouverte, dans l'ordre où on la voit */
const inOrder = computed<LeadSummary[]>(() => {
  if (display.value !== 'table') return flat.value;
  if (searching.value || tab.value === 'all') return everyone.value;
  const ids = new Set(listed.value.map((lead) => lead.id));
  return sorted(
    leads.value.filter((lead) => ids.has(lead.id)),
    sort.value,
  );
});

/** Un client s'ouvre. `entering` : depuis la liste ; on repart d'elle, sauf en revenant à celui où on s'était arrêté. */
export function follow(id: number, entering: boolean): void {
  const saved = browse.value;
  const same = !!saved && saved.key === listKey.value;
  const known = !!saved && saved.ids.includes(id);
  if (same && known && (!entering || saved.at === id)) {
    if (saved.at !== id) browse.value = { ...saved, at: id };
    return;
  }
  const ids = inOrder.value.map((lead) => lead.id);
  if (ids.includes(id)) browse.value = { key: listKey.value, title: listTitle.value, ids, at: id };
  else if (saved && known) browse.value = { ...saved, at: id };
}

const byId = computed(() => new Map(leads.value.map((lead) => [lead.id, lead])));
const present = (ids: readonly number[]) => ids.flatMap((id) => byId.value.get(id) ?? []);

export interface Place {
  title: string;
  leads: LeadSummary[];
  /** Position de ce client, à partir de 0 */
  at: number;
  /** Une série d'appels est en cours, et il en fait partie */
  calling: boolean;
}
/** Où en est ce client dans la liste suivie ; null : il n'en fait pas partie, ou il est seul */
export function placeOf(id: number | null): Place | null {
  const calling = !!run.value && !runDone.value && run.value.steps.some((step) => step.id === id);
  const title = calling ? run.value!.title : (browse.value?.title ?? '');
  const list = present(
    calling ? run.value!.steps.map((step) => step.id) : (browse.value?.ids ?? []),
  );
  const at = list.findIndex((lead) => lead.id === id);
  return at < 0 || list.length < 2 ? null : { title, leads: list, at, calling };
}

/** Le client ouvert en dernier dans cette même liste, passé le premier : on peut reprendre là */
export const resumable = computed(() => {
  if (browse.value?.key !== listKey.value) return null;
  const place = placeOf(browse.value.at);
  return place?.at && !place.calling ? place : null;
});
/** Le premier de la liste, tel qu'on la voit */
export const firstInOrder = computed(() => inOrder.value[0] ?? null);
