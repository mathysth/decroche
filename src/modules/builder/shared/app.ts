/**
 * A module written in the application: files (`module.json`, pages, a server file), a draft you work in, and published
 * versions. It only sees the core.
 */
import type {
  AppCode,
  CorePermission,
  FileRules,
  LeadKind,
  LocaleTexts,
  ModuleActionField,
  ModuleManifest,
  ModuleSetting,
  PlaceKindInfo,
  RecordField,
  SearchColumn,
  SearchExclusion,
  SearchFit,
  SpaceCategory,
} from '../../../sdk/shared.js';

/** Path → content */
export type AppFiles = Record<string, string>;

export const LIMITS = {
  files: 60,
  fileBytes: 200_000,
  totalBytes: 1_000_000,
  /** A piece of module data: a presentation with its images fits in it */
  recordBytes: 3_000_000,
  records: 50_000,
  request: 20_000,
} as const;

export const FILE_TYPES = ['vue', 'ts', 'js', 'json', 'css', 'svg', 'md'] as const;
const PATH = new RegExp(
  `^(?:[A-Za-z0-9_][A-Za-z0-9_.-]*/){0,5}[A-Za-z0-9_][A-Za-z0-9_.-]*\\.(?:${FILE_TYPES.join('|')})$`,
);
export const isFilePath = (path: string): boolean =>
  path.length <= 120 && PATH.test(path) && !path.includes('..');

/** When a page is in the menu. “mailbox”: the person has connected their email mailbox. */
export const APP_CONDITIONS = ['mailbox'] as const;
export interface AppPage {
  /** The end of its address: “” for the first one, “stats” for /m/<module>/stats */
  path: string;
  label: string;
  file: string;
  icon?: string;
  /** False: it opens from another page, not from the menu */
  menu?: boolean;
  /** In the menu only in this case; the page always opens by its address */
  when?: (typeof APP_CONDITIONS)[number];
  /** Its starting place in the menu: after this page (“clients”, “agenda”, “m.expenses”…) */
  after?: string;
  /** Other words that lead to it in the ⌘K search */
  words?: string;
  /** For administrators; the block on a client and the other pages stay open to everyone */
  adminOnly?: boolean;
}
export interface AppEvent {
  /** Without the module name: “signed” becomes “<module>.signed” */
  name: string;
  about: string;
}
export interface AppSecret {
  /** Capitals, digits and _: written as {{NOM}} in a core.http.json header */
  name: string;
  label: string;
}

/**
 * What the module knows about a client, shown in the client list: a column, the export, and a filter if wanted. Read
 * from its data, those of `collection` that have a `clientId`.
 */
export interface AppClientField {
  key: string;
  label: string;
  collection: string;
  /** `value` is read from another piece of data: that of `link.collection` whose number is in `link.field` */
  link?: { field: string; collection: string };
  /** The field to show; several pieces of data for a client: a comma between them */
  value: string;
  filter?: boolean;
  /** In a written search: “Chez {name}” */
  say?: string;
}
/**
 * Who, from a page: everyone if nothing is said, an administrator, or whoever added it (and an administrator).
 * `server`: nobody, only `server.js`, for data that gets frozen.
 */
export type AppWho = 'admin' | 'author' | 'server';
/**
 * What is said about a kind of data, and who touches it from a page. `server.js` is not bound by these rights: it does
 * the checking.
 */
export interface AppCollection {
  /** For the assistant and the AI that writes other modules */
  about?: string;
  read?: 'admin';
  create?: 'admin';
  update?: AppWho;
  remove?: AppWho;
}

/** What is said about the files it keeps (`core.files`), with the same rules */
export interface AppFileRules extends FileRules {
  about?: string;
}

/** What the sales audit log says about a module. Read even when disabled: the past stays readable. */
export interface AppJournal {
  /** The `log` actions (core.data.create and update) and their names: “Contract approved” */
  actions: Record<string, string>;
  /** The compared fields, in its data that has a `saleId`. `like`: reads like that field of a sale (“lines”) */
  fields: Record<string, { label: string; like?: string }>;
  /** Next to an action on a sale it already held something about: “Already under contract.” */
  note?: string;
}
/** On every sale: a block, one more action in its menu, and the log */
export interface AppSale {
  label: string;
  file: string;
  /** Opens `page` with the sale's number. `empty`: the action's name as long as it keeps nothing on it */
  menu?: { page: string; label: string; empty?: string };
  journal?: AppJournal;
}

/** What the assistant can propose to do in the module: a server.js `action`, with its values */
export interface AppAssistantAction {
  action: string;
  label: string;
  about?: string;
  input: Record<string, ModuleActionField>;
  adminOnly?: boolean;
}

/** A type of place in the open databases (Settings → Sources). What is not written is empty, and it is checked. */
export type AppTarget = Pick<PlaceKindInfo, 'id' | 'label' | 'entityType'> &
  Partial<Omit<PlaceKindInfo, 'id' | 'label' | 'entityType' | 'naf'>> & {
    naf?: { code: string; label?: string; keywords?: string[] }[];
  };
/** The trade of the clients we look for: their types, what we note about them, what we ask and where we search */
export interface AppTrade {
  kinds?: Omit<LeadKind, 'own'>[];
  /** Fields added to every client's record; with `ask`, the AI fills them in */
  fields?: RecordField[];
  fit?: SearchFit;
  columns?: SearchColumn[];
  examples?: string[];
  targets?: AppTarget[];
  exclude?: SearchExclusion[];
}
/** As the module registry reads it */
export const tradeManifest = (
  trade: AppTrade | undefined,
): Pick<ModuleManifest, 'leadKinds' | 'recordFields' | 'search'> => {
  if (!trade) return {};
  const { kinds, fields, targets = [], ...search } = trade;
  return {
    leadKinds: kinds,
    recordFields: fields,
    search: {
      ...search,
      targets: targets.map(({ naf = [], ...target }) => ({
        hint: '',
        osm: [],
        overture: [],
        foursquare: [],
        enabledByDefault: true,
        ...target,
        naf: naf.map(({ code, label = '', keywords = [] }) => ({ code, label, keywords })),
      })),
    },
  };
};

/** `module.json` */
export interface AppManifest {
  name: string;
  description: string;
  icon: string;
  category?: SpaceCategory;
  /** Its pages, block and data: for administrators only */
  adminOnly?: boolean;
  pages: AppPage[];
  /** A block on every client's page; `tab`: a whole tab, next to their notes */
  client?: { label: string; file: string; tab?: boolean };
  /** A block on every company found by a search, before it becomes a client */
  found?: { label: string; file: string };
  clientFields: AppClientField[];
  collections: Record<string, AppCollection>;
  files?: AppFileRules;
  sale?: AppSale;
  assistant: AppAssistantAction[];
  trade?: AppTrade;
  /** False: it waits for an administrator to turn it on */
  enabledByDefault?: boolean;
  permissions: CorePermission[];
  /** Sites core.http.json may talk to: “api.exemple.com” */
  hosts: string[];
  /** Other modules whose data it reads, without being able to touch it: their address name, “expenses” */
  reads: string[];
  secrets: AppSecret[];
  events: AppEvent[];
  settings: ModuleSetting[];
}

/** What an administrator has accepted */
export interface AppGrant {
  permissions: CorePermission[];
  hosts: string[];
  reads: string[];
}
export const NOTHING: AppGrant = { permissions: [], hosts: [], reads: [] };
/** What is still missing; empty: everything is accepted */
export const missingGrant = (
  { permissions, hosts, reads }: AppGrant,
  granted: AppGrant,
): AppGrant => ({
  permissions: permissions.filter((permission) => !granted.permissions.includes(permission)),
  hosts: hosts.filter((host) => !granted.hosts.includes(host)),
  reads: reads.filter((id) => !granted.reads.includes(id)),
});
export const isEmptyGrant = ({ permissions, hosts, reads }: AppGrant): boolean =>
  !permissions.length && !hosts.length && !reads.length;

export interface CodeError {
  file: string;
  line: number | null;
  message: string;
}

/** What everyone receives from a live, enabled module */
export interface LiveApp {
  id: string;
  version: number;
  /** Shipped with Décroche, and nobody has changed it */
  original: boolean;
  name: string;
  icon: string;
  category: SpaceCategory | null;
  pages: AppPage[];
  client: { label: string; tab: boolean } | null;
  found: { label: string } | null;
  sale: Pick<AppSale, 'label' | 'menu'> | null;
  clientFields: AppClientField[];
}
export interface BuilderStatus {
  apps: LiveApp[];
  /** Translations of their names, pages and settings, disabled ones included */
  texts: LocaleTexts;
  /** Module → what the log says about it, disabled ones included */
  journals: Record<string, AppJournal>;
  /** Those shipped with Décroche */
  shipped: string[];
  /** The AI can write: the Claude key is in place, and the person is an administrator */
  ai: boolean;
}

/** Shipped with Décroche: as is, or changed here */
export type ShippedState = 'original' | 'changed';

/** A line in Settings → Modules */
export interface AppSummary {
  id: string;
  name: string;
  description: string;
  icon: string;
  /** Null: never published */
  version: number | null;
  enabled: boolean;
  /** The draft is no longer what is live */
  changed: boolean;
  records: number;
  storedFiles: number;
  /** Null: made here */
  shipped: ShippedState | null;
}

export interface AppVersion {
  version: number;
  note: string;
  by: string | null;
  at: string;
  live: boolean;
}

/** The module open in the editor */
export interface AppDraft {
  id: string;
  files: AppFiles;
  /** Changes on every write: two people don't erase each other's work */
  revision: number;
  manifest: AppManifest | null;
  code: AppCode | null;
  errors: CodeError[];
  /** Permissions requested and not accepted yet */
  missing: AppGrant;
  secrets: { name: string; label: string; set: boolean }[];
  version: number | null;
  enabled: boolean;
  changed: boolean;
  shipped: ShippedState | null;
}

export interface LogLine {
  id: number;
  at: string;
  level: 'info' | 'error';
  text: string;
}

/* ---- Ask the AI ------------------------------------------------------------------------------------------------------- */

/** What the AI needs to know before going on */
export interface AppQuestion {
  question: string;
  /** Ready-made answers, one click each; another one can always be typed */
  choices: string[];
}

export type TurnState = 'running' | 'done' | 'stopped' | 'failed';
export interface AppTurn {
  id: number;
  request: string;
  /** Sent automatically, because the preview stopped */
  repair: boolean;
  /** Addresses of the images shown with the request */
  images: string[];
  /** What it was thinking, summed up */
  thinking: string;
  answer: string;
  steps: string[];
  /** The AI stopped there to ask; the next request answers */
  questions: AppQuestion[];
  state: TurnState;
  error: string | null;
  costUsd: number;
  at: string;
}
export type BuildEvent =
  | { type: 'start'; turnId: number }
  | { type: 'thinking'; text: string }
  | { type: 'text'; text: string }
  | { type: 'step'; label: string }
  /** A file starts being written: what follows replaces it from `from` to `to`, to its end when null */
  | { type: 'file'; path: string; from: number; to: number | null }
  | { type: 'code'; text: string }
  /** All of that file's text has been sent */
  | { type: 'written' }
  /** With `check`, the AI waits to know what the page looks like (POST seen) */
  | { type: 'draft'; draft: AppDraft; check?: string }
  | { type: 'end'; turn: AppTurn; draft: AppDraft };

/** The file people send each other */
export interface AppExport {
  format: 'decroche-module';
  version: 1;
  name: string;
  files: AppFiles;
}
