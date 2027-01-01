/** The modules written here, as seen from the UI: those running, their addresses, and what their permissions mean */
import { computed, ref } from 'vue';

import { isIcon, type IconName } from '../../../sdk/components';
import {
  addMessages,
  api,
  currentLocale,
  isAdmin,
  moduleSettings,
  moduleStatus,
  tr,
  trServer,
  type CorePermission,
  type FrameContext,
  type LeadColumn,
  type LeadFilter,
  type LeadSummary,
  type ModuleJournal,
  type ModuleSettingValues,
} from '../../../sdk/ui';

import type { AppManifest, AppPage, BuilderStatus, LiveApp } from '../shared/app';

export const API = '/modules/builder';
export const LIST_PAGE = '/settings/modules';
export const NEW_PAGE = '/modules/new';
export const NEW_LIST_PAGE = '/modules/new/list';
/** “detail/12”, or “?month=2026-03” for the first page */
export const pageOf = (id: string, path = ''): string =>
  `/m/${id}${path && !path.startsWith('?') ? '/' : ''}${path}`;
export const editPageOf = (id: string): string => `/modules/${id}/edit`;

const status = computed(() => {
  const found = moduleStatus<BuilderStatus>('builder');
  // Their names and settings are then translated everywhere, like those of other modules
  addMessages(found?.texts);
  return found;
});
export const liveApps = computed<LiveApp[]>(() => status.value?.apps ?? []);
export const aiReady = computed(() => status.value?.ai ?? false);

/* ---- In the client list (`clientFields`) -------------------------------------------------------------------------------- */
/** Values of their filters, across the clients the person sees: “<module>.<champ>” */
const fieldChoices = ref<Record<string, string[]>>({});
export async function loadFieldChoices(): Promise<void> {
  fieldChoices.value = await api.get<Record<string, string[]>>(`${API}/fields`);
}
const valuesOf = (lead: LeadSummary, id: string, key: string): readonly string[] =>
  (lead.facts[id]?.[key] as readonly string[] | undefined) ?? [];
const fields = computed(() =>
  liveApps.value.flatMap(({ id, clientFields }) =>
    clientFields.map((field, at) => ({ id, first: at === 0, ...field })),
  ),
);
export const fieldColumns = computed<LeadColumn[]>(() =>
  fields.value.map(({ id, key, label, first }) => ({
    key: first ? id : `${id}-${key}`,
    label: trServer(label),
    width: 150,
    text: (lead) => valuesOf(lead, id, key).join(', '),
  })),
);
export const fieldFilters = computed<LeadFilter[]>(() =>
  fields.value
    .filter(({ filter }) => filter)
    .map(({ id, key, label, say }) => ({
      key,
      owner: id,
      label: trServer(label),
      options: () =>
        (fieldChoices.value[`${id}.${key}`] ?? []).map((value) => ({ value, label: value })),
      values: (lead) => valuesOf(lead, id, key),
      ...(say && { say: (name: string) => trServer(say).replace('{name}', name) }),
      param: key,
      load: loadFieldChoices,
    })),
);

/* ---- The sales audit log: what they record in it, disabled ones included ------------------------------------------------ */
export const journal = computed<ModuleJournal>(() => {
  const all = Object.entries(status.value?.journals ?? {});
  const named = <T, R>(id: string, list: Record<string, T>, read: (value: T) => R) =>
    Object.entries(list).map(([key, value]) => [`${id}.${key}`, read(value)] as const);
  return {
    actions: Object.fromEntries(
      all.flatMap(([id, { actions }]) => named(id, actions, (label) => trServer(label))),
    ),
    fields: Object.fromEntries(
      all.flatMap(([id, { fields }]) =>
        named(id, fields, ({ label, like }) => ({ label: trServer(label), like })),
      ),
    ),
    note: ({ marks }) =>
      all.flatMap(([id, { note }]) => (note && marks[id] ? [trServer(note)] : [])).join(' ') ||
      null,
  };
});

export const isShippedApp = (id: string): boolean => !!status.value?.shipped.includes(id);
export const exportApp = (id: string): void =>
  Object.assign(document.createElement('a'), {
    href: `/api${API}/apps/${id}/export`,
    download: '',
  }).click();

/** A received module may name an icon this version does not have */
export const iconOf = (name: string | undefined): IconName => (isIcon(name) ? name : 'grid');

/** The most specific page for this end of address, and what is left of it: “detail/12” → detail, ['12'] */
export function findPage(
  pages: readonly AppPage[],
  parts: readonly string[],
): { page: AppPage; rest: string[] } | null {
  for (let length = parts.length; length >= 0; length -= 1) {
    const path = parts.slice(0, length).join('/');
    const page = pages.find((other) => other.path === path);
    if (page) return { page, rest: parts.slice(length) };
  }
  return pages[0] ? { page: pages[0], rest: [...parts] } : null;
}

export function contextOf(id: string, part: Partial<FrameContext>): FrameContext {
  return {
    locale: currentLocale(),
    view: '',
    rest: [],
    query: {},
    client: null,
    found: null,
    sale: null,
    settings: moduleSettings<ModuleSettingValues>(id) ?? {},
    editable: isAdmin.value,
    ...part,
  };
}
/** Before any publishing, a module only has its starting values */
export const draftSettings = (id: string, manifest: AppManifest | null): ModuleSettingValues => ({
  ...Object.fromEntries(
    (manifest?.settings ?? []).map(({ key, default: value }) => [key, value ?? '']),
  ),
  ...moduleSettings<ModuleSettingValues>(id),
});

/** Where a live module talks */
export const liveUrl = (id: string): string => `${API}/live/${id}`;

const PERMISSIONS: Record<CorePermission, string> = {
  'clients:read': tr('Lire tes clients'),
  'clients:write': tr('Ajouter et modifier tes clients'),
  'sales:read': tr('Lire tes ventes et tes paiements'),
  'sales:write': tr('Ajouter et modifier tes ventes'),
  'calls:read': tr('Lire tes appels'),
  'calls:write': tr('Noter des appels'),
  'team:read': tr('Voir qui est dans l’équipe'),
  'mail:read': tr(
    'Lire la boîte e-mail de chaque personne qui l’ouvre : ses messages et leurs pièces jointes',
  ),
  'mail:write': tr(
    'Écrire des e-mails au nom de la personne qui l’ouvre, en lui demandant avant chaque envoi, et ranger ses messages',
  ),
  'search:read': tr('Lire tes recherches de clients'),
  'search:run': tr(
    'Lancer des recherches de clients, dans ton budget du mois, et garder ce qu’elles trouvent',
  ),
  web: tr('Lire des pages publiques sur le web, et en ouvrir'),
  ai: tr('Se servir de l’IA, dans ton budget du mois'),
};
export const permissionText = (permission: CorePermission): string => PERMISSIONS[permission];

/** A request written on the creation page: the editor sends it when it opens */
export const pendingRequest: { id: string; text: string } = { id: '', text: '' };

const EMPTY_WORDS = new Set(
  'veux voudrais voudrait faudrait avoir faire crée créer creer module page application avec pour dans tous toutes tout toute mes mon mets mettre permet permette puisse pouvoir comme quand chaque qui que quoi une des les aussi want would like need make create build show with that this from have have every each'.split(
    ' ',
  ),
);
/** A working name drawn from the request, which also makes the address; the AI then chooses the one displayed */
export function nameFrom(request: string): string {
  const words = request
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 3 && !EMPTY_WORDS.has(word.toLowerCase()));
  const name = words.slice(0, 3).join(' ').slice(0, 40);
  return name ? name[0]!.toUpperCase() + name.slice(1) : tr('Nouveau module');
}
