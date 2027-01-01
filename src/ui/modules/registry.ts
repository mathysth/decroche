/** Modules enabled on the interface side, and what the core asks of them. Nothing here names a module. */
import { computed, ref, shallowRef } from 'vue';

import type { EnabledModules } from '../../shared/modules';
import type { ModuleSettingValues } from '../../shared/module-settings';
import { ownerOf } from '../../shared/module-links';
import type { SpaceCategory } from '../../shared/spaces';
import { NO_TRADE, provideTrade } from '../../shared/trade';
import type { AuditEntry } from '../../shared/audit';
import type { Sale } from '../../shared/sales';
import type { LeadDetail, LeadEvent } from '../../shared/types';
import { api } from '../api';
import type {
  EventLine,
  HintKey,
  LeadColumn,
  LeadFilter,
  PhotoMark,
  SaleLink,
  UiModule,
  UiSlot,
} from './types';

const registered = shallowRef<readonly UiModule[]>([]);
const state = ref<EnabledModules>({
  enabled: [],
  status: {},
  settings: {},
  categories: {},
  blocks: false,
  trade: NO_TRADE,
});

/** Only once at startup (load.ts); the tests use it too */
export function setUiModules(modules: readonly UiModule[]): void {
  registered.value = modules;
  provideTrade(() => state.value.trade);
}
export function setEnabledModules(next: EnabledModules): void {
  state.value = next;
}
/** To reread after enabling or disabling a module: the interface follows without reloading the page */
export async function loadEnabledModules(): Promise<void> {
  setEnabledModules(await api.get<EnabledModules>('/modules/enabled'));
}

export const registeredUiModules = (): readonly UiModule[] => registered.value;
/** In the server's order: a module comes after those it needs */
export const uiModules = computed(() =>
  state.value.enabled.flatMap((id) => registered.value.find((module) => module.id === id) ?? []),
);
export const isModuleOn = (id: string): boolean => state.value.enabled.includes(id);
/** The function lent by another module, or null if it is off or absent */
export const service = <N extends keyof DecrocheUiServices>(
  name: N,
): DecrocheUiServices[N] | null =>
  uiModules.value.find(({ id }) => id === ownerOf(name))?.services?.[name] ?? null;
/** What `status` returns on the server side; undefined if the module is off */
export const moduleStatus = <T>(id: string): T | undefined =>
  state.value.status[id] as T | undefined;
/** Values of the settings it declares in its manifest */
export const moduleSettings = <T = ModuleSettingValues>(id: string): T | undefined =>
  state.value.settings[id] as T | undefined;
/** At least one module returns blocks for a client */
export const hasLeadBlocks = computed(() => state.value.blocks);

const each = <T>(pick: (module: UiModule) => readonly T[] | undefined): T[] =>
  uiModules.value.flatMap((module) => pick(module) ?? []);
/** A module that gets it wrong doesn't break the page */
function safely<T>(module: UiModule, action: () => T, fallback: T): T {
  try {
    return action();
  } catch (error) {
    console.error(`Module « ${module.id} »`, error);
    return fallback;
  }
}
function firstOf<T>(pick: (module: UiModule) => T | null | undefined): T | null {
  for (const module of uiModules.value) {
    const value = safely(module, () => pick(module), null);
    if (value !== null && value !== undefined) return value;
  }
  return null;
}

export const leadPages = computed(() => each((module) => module.leadPages));
/** A page goes in the space it names, otherwise its module's */
const inSpaces = <T extends { category?: SpaceCategory }>(
  pick: (module: UiModule) => readonly T[] | undefined,
) =>
  uiModules.value.flatMap((module) =>
    (pick(module) ?? []).map((page) => ({
      ...page,
      category: page.category ?? state.value.categories[module.id],
    })),
  );
export const navPages = computed(() => inSpaces((module) => module.navPages));
/** One key per module: two modules may name their block the same */
export const leadCards = computed(() =>
  uiModules.value.flatMap(({ id, leadCards = [] }) =>
    leadCards.map((card) => ({ ...card, key: `${id}:${card.key}` })),
  ),
);
export const sidePanels = computed(() =>
  uiModules.value.flatMap(({ id, panel }) => (panel ? [{ id, ...panel }] : [])),
);
export const moduleCommands = (typed: string) =>
  uiModules.value.flatMap(
    (module) => safely(module, () => module.commands?.(typed), undefined) ?? [],
  );
export const moduleSalesPages = computed(() => inSpaces((module) => module.salesPages));
export const moduleSettingsPages = computed(() => each((module) => module.settingsPages));
export const moduleKeys = computed(() =>
  uiModules.value.flatMap((module) => safely(module, () => module.keys?.() ?? [], [])),
);
/** Two modules may use the same template: the line is written only once */
export const moduleAiTasks = computed(() =>
  each((module) => module.aiTasks).filter(
    ({ task }, at, all) => all.findIndex((other) => other.task === task) === at,
  ),
);
export const hasScores = computed(() => uiModules.value.some(({ scores }) => scores));
export const moreClients = computed(() => each(({ moreClients: more }) => more && [more])[0]);
export const leadOrigin = (lead: LeadDetail) => firstOf((module) => module.origin?.(lead));
export function refreshModules(): void {
  for (const module of uiModules.value) safely(module, () => module.refresh?.(), undefined);
}
/** Actions added to a sale's menu. `key`: “<module>:<geste>” */
export const saleLinks = (sale: Sale): SaleLink[] =>
  uiModules.value.flatMap((module) =>
    safely(module, () => module.saleLinks?.(sale) ?? [], []).map((link) => ({
      ...link,
      key: `${module.id}:${link.key}`,
    })),
  );
/* The audit log keeps the actions of a disabled module: we read them from all installed ones */
export const moduleAuditLabel = (action: string): string | undefined =>
  registered.value.map(({ journal }) => journal?.actions?.[action]).find(Boolean);
export const moduleAuditField = (field: string) =>
  registered.value.map(({ journal }) => journal?.fields?.[field]).find(Boolean);
export const moduleAuditNotes = (entry: AuditEntry): string[] =>
  registered.value.flatMap(
    (module) => safely(module, () => module.journal?.note?.(entry), null) ?? [],
  );
export const listLinks = computed(() => each((module) => module.listLinks));
export const moduleColumns = computed<LeadColumn[]>(() => each((module) => module.columns));
/** `id`: key kept in the lists, “<module>:<filtre>” */
export const moduleFilters = computed<(LeadFilter & { id: string })[]>(() =>
  uiModules.value.flatMap(({ id, filters = [] }) =>
    filters.map((filter) => ({ ...filter, id: `${filter.owner ?? id}:${filter.key}` })),
  ),
);
/** Values offered by the module filters. A failure doesn't prevent seeing the list. */
export async function loadModuleFilters(): Promise<void> {
  await Promise.all(
    moduleFilters.value.map((filter) =>
      filter.load?.().catch((error: unknown) => console.error(`Filtre « ${filter.id} »`, error)),
    ),
  );
}
export const moduleNotices = computed(() =>
  uiModules.value.flatMap((module) => safely(module, () => module.notices?.() ?? [], [])),
);
export const slotComponents = (slot: UiSlot) =>
  each((module) => (module.slots?.[slot] ? [{ id: module.id, view: module.slots[slot]! }] : []));
/** The last one wins: it builds on the others */
export const moduleHint = (key: HintKey): string | null =>
  each((module) => (module.hints?.[key] ? [module.hints[key]!] : [])).at(-1) ?? null;

export const photoMarks =
  (lead: LeadDetail) =>
  (url: string): PhotoMark[] =>
    uiModules.value.flatMap(
      (module) => safely(module, () => module.photoMark?.(lead, url), null) ?? [],
    );
export const emailTokens = computed(() => each((module) => module.emailTokens));

export async function emailImage(lead: LeadDetail): Promise<{ url: string; alt: string } | null> {
  for (const module of uiModules.value) {
    const image = await module.emailImage?.(lead).catch(() => null);
    if (image) return image;
  }
  return null;
}

/** Null: nothing to show for this event */
export function moduleEventLine(event: LeadEvent): EventLine | null {
  for (const module of uiModules.value) {
    const line = safely(module, () => module.thread?.say(event), undefined);
    if (line !== undefined) return line;
  }
  return null;
}
export const isModuleEcho = (
  event: LeadEvent,
  context: Parameters<NonNullable<NonNullable<UiModule['thread']>['isEcho']>>[1],
): boolean =>
  uiModules.value.some((module) =>
    safely(module, () => module.thread?.isEcho?.(event, context) ?? false, false),
  );

export const mainPhoneHint = (lead: LeadDetail) =>
  firstOf((module) => module.mainPhoneHint?.(lead));
export const moduleOpening = (lead: LeadDetail, who: string) =>
  firstOf((module) => module.opening?.(lead, who));
export const wonText = (lead: LeadDetail) => firstOf((module) => module.wonText?.(lead));
export const isModuleWorking = (lead: LeadDetail): boolean =>
  uiModules.value.some((module) => safely(module, () => module.isWorking?.(lead) ?? false, false));
export const deleteWarnings = (lead: LeadDetail): string[] =>
  uiModules.value.flatMap(
    (module) => safely(module, () => module.deleteWarning?.(lead), null) ?? [],
  );

/** They decline: each module can offer to tidy away what it had prepared. Returns the most recent record. */
export async function afterRefusal(lead: LeadDetail, reason: string): Promise<LeadDetail> {
  let current = lead;
  for (const module of uiModules.value)
    current = (await module.onRefused?.(current, reason)) ?? current;
  return current;
}
