/**
 * Which list is being viewed: what's waiting, the new ones, what's planned, everyone, or a search. A single source for
 * conversations, stages, table, “Next” and call runs. Kept from page to page and across reloads.
 */
import { computed, ref, watch } from 'vue';
import type { LocationQuery } from 'vue-router';

import { leadKind } from '../../shared/trade';
import { currentLocale, tr, trServer } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import {
  EMPTY_FILTERS,
  ViewFiltersSchema,
  type AiSearch,
  type LeadView,
  type ViewFilters,
} from '../../shared/views';
import { api, errorMessage } from '../api';
import { confirmAction, toast } from '../feedback';
import { activeFilters } from '../filter-labels';
import { isUsable, matchesView, sameFilters, views } from '../lead-views';
import { leadName, leads } from '../leads';
import { moduleColumns, moduleFilters } from '../modules/registry';
import { stepOf, steps } from '../pipeline';
import { products } from '../products';
import { accountOptions, isAdmin, me } from '../session';
import { isSegment, PERIODS, type Period } from '../stages';
import { statusDef, statuses } from '../statuses';
import { tags } from '../tags';
import { ask, matching, without, type AskContext } from './ask';
import {
  byUrgency,
  calls,
  due,
  dueCalls,
  dueEmails,
  dueLeads,
  emails,
  fresh,
  maybeOpenedEmails,
  neverOpenedEmails,
  now,
  openedEmails,
  toApprove,
  type DueKind,
} from './inbox';

export type Tab = 'todo' | 'calls' | 'emails' | 'new' | 'all';
export type Display = 'chats' | 'steps' | 'table';
export const TAB_LABELS: Record<Tab, string> = {
  todo: tr('À faire'),
  calls: tr('Appels'),
  emails: tr('E-mails'),
  new: tr('Nouveaux'),
  all: tr('Tous'),
};
type Sort = NonNullable<ViewFilters['sort']>;
export type SortKey = Sort['key'];

/* ---- What is kept --------------------------------------------------------------------------------------------------- */
const LIST_KEY = 'decroche.clientsList';
const DISPLAY_KEY = 'decroche.clientsDisplay.v2';
const TABS: readonly unknown[] = ['todo', 'calls', 'emails', 'new', 'all'] satisfies Tab[];
const DISPLAYS: readonly unknown[] = ['chats', 'steps', 'table'] satisfies Display[];

function kept(): { tab: Tab; query: string; filters: ViewFilters; viewId: number | null } | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(LIST_KEY) ?? 'null') as Record<
      string,
      unknown
    > | null;
    const filters = ViewFiltersSchema.safeParse(value?.filters);
    if (!value || !filters.success || !TABS.includes(value.tab)) return null;
    return {
      tab: value.tab as Tab,
      query: typeof value.query === 'string' ? value.query : '',
      filters: filters.data,
      viewId: typeof value.viewId === 'number' ? value.viewId : null,
    };
  } catch {
    return null;
  }
}
const before = kept();
/** First visit of the tab: the list chosen as opening list is shown (see openFirstList) */
let untouched = !before;

export const tab = ref<Tab>(before?.tab ?? 'all');
export const query = ref(before?.query ?? '');
export const filters = ref<ViewFilters>(before?.filters ?? EMPTY_FILTERS);
/** Open saved list; its filters may have changed since (see `changed`) */
export const viewId = ref<number | null>(before?.viewId ?? null);

const opened = computed(() => views.value.find((view) => view.id === viewId.value) ?? null);
/** Open AI search; `records`: they are the records found that day */
export const aiSearch = computed(() => opened.value?.ai ?? null);
const aiRecords = computed(() => (aiSearch.value?.mode === 'records' ? aiSearch.value : null));
export const aiReasons = computed(
  () => new Map(aiRecords.value?.matches.map(({ id, reason }) => [id, reason])),
);
// Words searched by hand: we leave the records found by AI, which stay kept
watch(
  query,
  (value) => {
    if (value && aiRecords.value) viewId.value = null;
  },
  { flush: 'sync' },
);

const savedDisplay = localStorage.getItem(DISPLAY_KEY);
export const display = ref<Display>(
  DISPLAYS.includes(savedDisplay) ? (savedDisplay as Display) : 'table',
);
watch(display, (value) => localStorage.setItem(DISPLAY_KEY, value));
watch([tab, query, filters, viewId], () => {
  untouched = false;
  const value = {
    tab: tab.value,
    query: query.value,
    filters: filters.value,
    viewId: viewId.value,
  };
  sessionStorage.setItem(LIST_KEY, JSON.stringify(value));
});

/* ---- The search ------------------------------------------------------------------------------------------------------- */
const context = computed<AskContext>(() => ({
  leads: leads.value,
  steps: steps.value,
  statuses: statuses.value.map(({ key, label, role }) => ({ key, role, label: trServer(label) })),
  tags: tags.value,
  modules: moduleFilters.value,
  products: products.value,
  people: isAdmin.value ? accountOptions.value : [],
  me: me.value?.id ?? null,
  locale: currentLocale(),
  now: now.value,
}));
export const asked = computed(() => ask(query.value, context.value));

/** The server also searches the records: rooms, equipment, legal name, address */
const found = ref<ReadonlySet<number>>(new Set());
let timer = 0;
let turn = 0;
watch(
  () => asked.value.words.join(' '),
  (text) => {
    clearTimeout(timer);
    const mine = ++turn;
    if (text.length < 2) {
      found.value = new Set();
      return;
    }
    timer = window.setTimeout(async () => {
      try {
        const list = await api.get<LeadSummary[]>(`/leads?q=${encodeURIComponent(text)}`);
        if (mine === turn) found.value = new Set(list.map((lead) => lead.id));
      } catch {
        // Offline or server busy: the local search is enough
      }
    }, 180);
  },
  { immediate: true },
);

/** A search or filters: we look at everyone, not just the tab */
export const searching = computed(
  () =>
    !!aiRecords.value ||
    !!query.value.trim() ||
    // An AI search may only ask for a sort order
    !sameFilters(aiSearch.value ? filters.value : { ...filters.value, sort: null }, EMPTY_FILTERS),
);

/** The sentence and the filters combined: what is kept in a saved list */
export const wanted = computed<ViewFilters>(() => {
  const said = asked.value.filters;
  const result: Record<string, unknown> = { ...filters.value };
  for (const [key, value] of Object.entries(said))
    if (Array.isArray(value))
      result[key] = [...new Set([...(result[key] as unknown[]), ...(value as unknown[])])];
    else if (value) result[key] ??= value;
  return result as ViewFilters;
});
/** Free words or “late” can't be kept */
const keepable = computed(
  () => !aiRecords.value && !asked.value.words.length && !asked.value.tests.length,
);
/** Already saved: the same list rebuilt by hand */
const twin = computed(
  () =>
    (keepable.value &&
      views.value.find(
        (view) => view.ai?.mode !== 'records' && sameFilters(view.filters, wanted.value),
      )) ||
    null,
);
/** The open saved list; nothing filters anymore, we're no longer in it */
export const currentView = computed<LeadView | null>(() =>
  searching.value ? (opened.value ?? twin.value) : null,
);
export const canKeep = computed(() => searching.value && keepable.value && !twin.value);

/** What narrows the list, put into words, to remove one by one */
export interface Part {
  key: string;
  label: string;
  remove: () => void;
}
export const parts = computed<Part[]>(() => {
  const chosen = activeFilters(filters.value).map((filter) => ({
    key: filter.key,
    label: filter.label,
    remove: () => (filters.value = filter.without),
  }));
  return [
    ...chosen,
    // Already chosen in the menu: only once on screen
    ...asked.value.parts
      .filter((part) => !chosen.some(({ label }) => label === part.label))
      .map((part) => ({
        key: `said-${part.words}`,
        label: part.label,
        remove: () => (query.value = without(query.value, part.words)),
      })),
  ];
});

/** What is being viewed, in a few words: the name of a call run, of an export */
export const listTitle = computed(() => {
  if (currentView.value) return trServer(currentView.value.name);
  if (!searching.value) return TAB_LABELS[tab.value];
  return parts.value.map((part) => part.label).join(', ') || query.value.trim();
});

/* ---- The order -------------------------------------------------------------------------------------------------------- */
const time = (iso: string | null) => (iso ? Date.parse(iso) : null);
const moduleSort = (key: SortKey) => moduleColumns.value.find((column) => column.key === key)?.sort;
/** Value to compare; null: always at the end, in both directions */
function sortValue(lead: LeadSummary, key: Sort['key']): string | number | null {
  switch (key) {
    case 'name':
      return leadName(lead).toLowerCase();
    case 'city':
      return lead.city?.toLowerCase() ?? null;
    case 'activity':
      return lead.activity;
    case 'status':
      return (
        steps.value.indexOf(stepOf(lead.status)) * 1000 + (statusDef(lead.status)?.position ?? 99)
      );
    case 'score':
      return lead.fitScore;
    case 'lastCall':
      return time(lead.lastCallAt);
    default:
      return moduleSort(key)?.value(lead) ?? null;
  }
}
export function sorted(list: LeadSummary[], sort: ViewFilters['sort']): LeadSummary[] {
  const urgent = byUrgency(list);
  if (!sort) return urgent;
  if (sort.key === 'next') return sort.dir === 1 ? urgent : urgent.reverse();
  return urgent
    .map((lead) => ({ lead, value: sortValue(lead, sort.key) }))
    .sort((a, b) => {
      if (a.value === b.value) return 0;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      return (a.value < b.value ? -1 : 1) * sort.dir;
    })
    .map(({ lead }) => lead);
}
export const sort = computed(() => filters.value.sort);
/** Score and last call start with the highest; a module chooses */
const usualDir = (key: SortKey) =>
  key === 'score' || key === 'lastCall' || moduleSort(key)?.largestFirst ? -1 : 1;
export const isReversed = computed(
  () => !!sort.value && sort.value.dir !== usualDir(sort.value.key),
);
/** The same one twice: the other direction */
export function sortBy(key: SortKey): void {
  const current = filters.value.sort ?? { key: 'next', dir: 1 };
  const dir = current.key === key ? (current.dir === 1 ? -1 : 1) : usualDir(key);
  filters.value = { ...filters.value, sort: key === 'next' && dir === 1 ? null : { key, dir } };
}

/* ---- Clients, in displayed order ----------------------------------------------------------------------------------------- */
export interface Group {
  key: string;
  title: string;
  leads: LeadSummary[];
  /** What to do with the whole group */
  kind?: DueKind;
  /** Sorted by date, in “Calls” and “E-mails” */
  period?: Period;
  color?: string;
}
const DUE_TITLES: Record<DueKind, string> = {
  meeting: tr('Rendez-vous'),
  reply: tr('Ils ont répondu'),
  silent: tr('Sans nouvelles'),
  call: tr('À appeler'),
  email: tr('À écrire'),
  approve: tr('E-mails à valider'),
};
const PERIOD_TITLES: Record<Period, string> = {
  late: tr('En retard'),
  today: tr('Aujourd’hui'),
  later: tr('À venir'),
};
const dated = (kind: 'call' | 'email', lists: Record<Period, LeadSummary[]>): Group[] =>
  PERIODS.map((period) => ({
    key: period,
    kind,
    period,
    title: PERIOD_TITLES[period],
    leads: lists[period],
  }));
/** The most advanced first: that's where a call matters most */
const STEP_ORDER = ['interested', 'contacted', 'new', 'won', 'lost'];
const stepRank = (key: string) => {
  const rank = STEP_ORDER.indexOf(key);
  // An admin stage sits between “Contacted” and “To contact”
  return rank < 0 ? 2.5 : rank;
};

/** Those from the search; without a search, everyone */
export const everyone = computed<LeadSummary[]>(() => {
  const list = sorted(
    leads.value.filter((lead) => matchesView(lead, filters.value, now.value)),
    filters.value.sort,
  );
  if (aiRecords.value) {
    const byId = new Map(list.map((lead) => [lead.id, lead]));
    return aiRecords.value.matches.flatMap(({ id }) => byId.get(id) ?? []);
  }
  if (!query.value.trim()) return list;
  return matching(asked.value, list, {
    now: now.value,
    found: found.value,
    query: query.value,
  });
});
/** A tab's clients, each only once */
const IN_TAB: Record<Exclude<Tab, 'all'>, () => LeadSummary[]> = {
  todo: () => dueLeads.value,
  calls: () => [...dueCalls.value, ...calls.value.later],
  emails: () => [
    ...dueEmails.value,
    ...emails.value.later,
    ...openedEmails.value,
    ...maybeOpenedEmails.value,
    ...neverOpenedEmails.value,
  ],
  new: () => fresh.value,
};
export const groups = computed<Group[]>(() => {
  if (searching.value) return [{ key: 'found', title: '', leads: everyone.value }];
  // A chosen order replaces the tab's groups: otherwise each group would be sorted separately
  if (sort.value && tab.value !== 'all')
    return [{ key: 'sorted', title: '', leads: sorted(IN_TAB[tab.value](), sort.value) }];
  switch (tab.value) {
    case 'todo':
      return (Object.keys(DUE_TITLES) as DueKind[]).map((kind) => ({
        key: kind,
        kind,
        title: DUE_TITLES[kind],
        leads: due.value[kind],
      }));
    case 'calls':
      return dated('call', calls.value);
    case 'emails':
      return [
        { key: 'reply', kind: 'reply', title: DUE_TITLES.reply, leads: due.value.reply },
        { key: 'approve', kind: 'approve', title: DUE_TITLES.approve, leads: toApprove.value },
        ...dated('email', emails.value),
        { key: 'opened', title: tr('Ont ouvert, sans répondre'), leads: openedEmails.value },
        { key: 'maybe-opened', title: tr('Ont peut-être ouvert'), leads: maybeOpenedEmails.value },
        { key: 'never-opened', title: tr('N’ont jamais ouvert'), leads: neverOpenedEmails.value },
      ];
    case 'new':
      return [{ key: 'new', title: '', leads: fresh.value }];
    case 'all':
      return [...steps.value]
        .sort((a, b) => stepRank(a.key) - stepRank(b.key))
        .map((step) => ({
          key: step.key,
          title: step.label,
          color: step.color,
          leads: everyone.value.filter((lead) => step.statuses.includes(lead.status)),
        }));
  }
});
/** Collapsed groups of “All”: the lost ones, unless opened */
export const folded = ref<ReadonlySet<string>>(new Set(['lost']));
export function toggleFold(key: string): void {
  const next = new Set(folded.value);
  if (!next.delete(key)) next.add(key);
  folded.value = next;
}
export const isFolded = (group: Group) => !!group.title && folded.value.has(group.key);
export const shown = computed<Group[]>(() => groups.value.filter((group) => group.leads.length));
/** What is visible, in order: the keyboard and “Next” move through it */
export const flat = computed(() =>
  shown.value.flatMap((group) => (isFolded(group) ? [] : group.leads)),
);
/** The whole list, collapsed groups included: an export or “Select the whole list” forgets no one */
export const listed = computed(() => shown.value.flatMap((group) => group.leads));
/** Those who can be called in a row: a callback planned later waits for its day, an e-mail isn't a call */
export const toCall = computed(() => {
  if (searching.value) return listed.value;
  if (tab.value === 'emails') return [];
  return tab.value === 'calls' ? dueCalls.value : listed.value;
});

export function setDisplay(next: Display): void {
  display.value = next;
}

/* ---- Change list --------------------------------------------------------------------------------------------------------- */
export function show(next: Tab): void {
  tab.value = next;
  query.value = '';
  filters.value = EMPTY_FILTERS;
  viewId.value = null;
}
export function setFilters(next: Partial<ViewFilters>): void {
  filters.value = { ...filters.value, ...next };
}
/** A saved list. “Today” and “All” are already tabs. */
export function openView(view: LeadView): void {
  const known = tabOf(view);
  if (known) {
    show(known);
    return;
  }
  query.value = '';
  filters.value = view.filters;
  viewId.value = view.id;
}
export function tabOf(view: LeadView): Tab | null {
  if (view.ai) return null;
  if (sameFilters(view.filters, EMPTY_FILTERS)) return 'all';
  return sameFilters(view.filters, { ...EMPTY_FILTERS, segment: 'today' }) ? 'todo' : null;
}
/** Stop viewing it: back to the previous tab, the list stays saved */
export const leaveView = (): void => show(tab.value);
/** True if it was deleted */
export async function removeView(view: LeadView): Promise<boolean> {
  const ok = await confirmAction({
    title: tr('Supprimer « {name} » ?', { name: trServer(view.name) }),
    message: tr('Seule la liste disparaît : ses clients ne changent pas.'),
    confirmLabel: tr('Supprimer la liste'),
    danger: true,
  });
  if (!ok) return false;
  try {
    const next = await api.delete<LeadView[]>(`/views/${view.id}`);
    if (viewId.value === view.id) leaveView();
    views.value = next;
    return true;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    return false;
  }
}
/** Runs the search, keeps it and opens it; the same one run again updates its own */
export async function searchWithAi(query: string, mode: AiSearch['mode']): Promise<void> {
  const result = await api.post<{ view: LeadView; views: LeadView[] }>('/leads/ai-search', {
    query,
    mode,
  });
  views.value = result.views;
  openView(result.view);
}
/** On the first visit, the opening list chosen by this account */
export function openFirstList(): void {
  const first = views.value.find((view) => view.isDefault && isUsable(view));
  if (untouched && first) openView(first);
}

/**
 * List requested by a URL: `/clients?filter=new`, `?tag=4`, `?q=lyon`, and the old URLs kept in bookmarks. True if
 * something was requested.
 */
export function applyQuery(asking: LocationQuery): boolean {
  const text = (key: string) => (typeof asking[key] === 'string' ? asking[key].trim() : '');
  const id = (key: string) => {
    const value = Number(text(key));
    return Number.isInteger(value) && value > 0 ? [value] : [];
  };
  const step = steps.value.find((item) => item.key === text('step'));
  const type = text('type');
  const segment = text('segment');
  const fromModules = Object.fromEntries(
    moduleFilters.value.flatMap(({ id: filter, param, options }) => {
      const value = param ? options().find((option) => String(option.value) === text(param)) : null;
      return value ? [[filter, [value.value]]] : [];
    }),
  );
  const wantedFilters: Partial<ViewFilters> = {
    ...(id('tag').length ? { tags: id('tag') } : {}),
    ...(Object.keys(fromModules).length ? { modules: fromModules } : {}),
    ...(id('product').length ? { products: id('product') } : {}),
    ...(step ? { statuses: step.statuses } : {}),
    ...(leadKind(type) ? { activities: [type] } : {}),
    ...(isSegment(segment) && segment !== 'all' && segment !== 'today' ? { segment } : {}),
  };
  let packed: ViewFilters | null = null;
  try {
    const result = ViewFiltersSchema.safeParse(JSON.parse(text('f') || 'null'));
    packed = result.success ? result.data : null;
  } catch {
    packed = null;
  }
  const q = text('q');
  const tabs: Record<string, Tab> = { today: 'todo', planned: 'calls' };
  const asksFor = [text('filter'), segment].map((value) => tabs[value] ?? value);
  const nextTab = asksFor.find((value): value is Tab => TABS.includes(value));
  const view = views.value.find((item) => String(item.id) === text('view'));

  if (!q && !packed && !nextTab && !view && !Object.keys(wantedFilters).length) return false;
  show(nextTab ?? 'all');
  if (view) openView(view);
  if (packed) filters.value = packed;
  if (Object.keys(wantedFilters).length) filters.value = { ...filters.value, ...wantedFilters };
  query.value = q;
  return true;
}

/* ---- The next one ------------------------------------------------------------------------------------------------------------ */
/** The list order at the moment this client was opened: they leave it as soon as they stop waiting */
let order: { id: number; ids: number[] } = { id: 0, ids: [] };
export function rememberPlace(id: number): void {
  if (order.id !== id) order = { id, ids: flat.value.map((lead) => lead.id) };
}
/** The one after in the open list, otherwise the first one waiting */
export function nextAfter(id: number): LeadSummary | null {
  const pool = flat.value;
  const place = order.id === id ? order.ids.indexOf(id) : -1;
  for (const next of order.ids.slice(place + 1)) {
    const lead = place >= 0 && next !== id && pool.find((item) => item.id === next);
    if (lead) return lead;
  }
  return [...pool, ...dueLeads.value].find((lead) => lead.id !== id) ?? null;
}
