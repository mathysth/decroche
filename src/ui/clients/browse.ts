/**
 * Move from one record to another without going back to the list: the current list, frozen when a client is opened.
 * Changing their status may drop them from the filter, their place is kept anyway. During a call run, the run is
 * followed.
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
  /** Which list it comes from: another list, and we start again from that one */
  key: string;
  title: string;
  ids: number[];
  /** The last client opened */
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
/** Specific to this browser tab: two tabs can follow two lists */
const browse = ref<Browse | null>(read());
watch(browse, (value) => sessionStorage.setItem(KEY, JSON.stringify(value)));

export const listKey = computed(() =>
  JSON.stringify([tab.value, query.value.trim(), filters.value, viewId.value, display.value]),
);
/** The open list, in the order you see it */
const inOrder = computed<LeadSummary[]>(() => {
  if (display.value !== 'table') return flat.value;
  if (searching.value || tab.value === 'all') return everyone.value;
  const ids = new Set(listed.value.map((lead) => lead.id));
  return sorted(
    leads.value.filter((lead) => ids.has(lead.id)),
    sort.value,
  );
});

/** A client opens. `entering`: from the list; we start again from it, unless returning to the one where we stopped. */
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
  /** Position of this client, starting at 0 */
  at: number;
  /** A call run is in progress, and this client is part of it */
  calling: boolean;
}
/** Where this client stands in the followed list; null: not part of it, or alone */
export function placeOf(id: number | null): Place | null {
  const calling = !!run.value && !runDone.value && run.value.steps.some((step) => step.id === id);
  const title = calling ? run.value!.title : (browse.value?.title ?? '');
  const list = present(
    calling ? run.value!.steps.map((step) => step.id) : (browse.value?.ids ?? []),
  );
  const at = list.findIndex((lead) => lead.id === id);
  return at < 0 || list.length < 2 ? null : { title, leads: list, at, calling };
}

/** The client last opened in this same list, past the first one: you can resume there */
export const resumable = computed(() => {
  if (browse.value?.key !== listKey.value) return null;
  const place = placeOf(browse.value.at);
  return place?.at && !place.calling ? place : null;
});
/** The first of the list, as you see it */
export const firstInOrder = computed(() => inOrder.value[0] ?? null);
