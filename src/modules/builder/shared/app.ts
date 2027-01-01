/**
 * Un module écrit dans l'application : des fichiers (`module.json`, des pages, un fichier serveur), un brouillon où l'on
 * travaille, et des versions mises en ligne. Il ne voit que le core.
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

/** Chemin → contenu */
export type AppFiles = Record<string, string>;

export const LIMITS = {
  files: 60,
  fileBytes: 200_000,
  totalBytes: 1_000_000,
  /** Une donnée du module : une présentation avec ses images tient dedans */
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

/** Quand une page est dans le menu. « mailbox » : la personne a connecté sa boîte e-mail. */
export const APP_CONDITIONS = ['mailbox'] as const;
export interface AppPage {
  /** La fin de son adresse : « » pour la première, « stats » pour /m/<module>/stats */
  path: string;
  label: string;
  file: string;
  icon?: string;
  /** Faux : elle s'ouvre depuis une autre page, pas depuis le menu */
  menu?: boolean;
  /** Dans le menu seulement dans ce cas ; la page s'ouvre toujours par son adresse */
  when?: (typeof APP_CONDITIONS)[number];
  /** Sa place de départ dans le menu : après cette page (« clients », « agenda », « m.expenses »…) */
  after?: string;
  /** D'autres mots qui y mènent dans la recherche ⌘K */
  words?: string;
  /** Pour les administrateurs ; le bloc chez un client et les autres pages restent à tout le monde */
  adminOnly?: boolean;
}
export interface AppEvent {
  /** Sans le nom du module : « signed » devient « <module>.signed » */
  name: string;
  about: string;
}
export interface AppSecret {
  /** Majuscules, chiffres et _ : s'écrit {{NOM}} dans un en-tête de core.http.json */
  name: string;
  label: string;
}

/**
 * Ce que le module sait d'un client, montré dans la liste des clients : une colonne, l'export, et un filtre si on veut.
 * Lu dans ses données, celles de `collection` qui ont un `clientId`.
 */
export interface AppClientField {
  key: string;
  label: string;
  collection: string;
  /** `value` se lit dans une autre donnée : celle de `link.collection` dont le numéro est dans `link.field` */
  link?: { field: string; collection: string };
  /** Le champ à montrer ; plusieurs données pour un client : une virgule entre elles */
  value: string;
  filter?: boolean;
  /** Dans une recherche écrite : « Chez {name} » */
  say?: string;
}
/**
 * Qui, depuis une page : tout le monde sans rien dire, un administrateur, ou celui qui l'a ajoutée (et un administrateur).
 * `server` : personne, seulement `server.js`, pour une donnée qui se fige.
 */
export type AppWho = 'admin' | 'author' | 'server';
/** Ce qu'on dit d'une sorte de donnée, et qui y touche depuis une page. `server.js` n'est pas tenu par ces droits : c'est lui qui vérifie. */
export interface AppCollection {
  /** Pour l'assistant et l'IA qui écrit d'autres modules */
  about?: string;
  read?: 'admin';
  create?: 'admin';
  update?: AppWho;
  remove?: AppWho;
}

/** Ce qu'on dit des fichiers qu'il garde (`core.files`), avec les mêmes règles */
export interface AppFileRules extends FileRules {
  about?: string;
}

/** Ce que le journal des ventes dit d'un module. Lu même éteint : le passé reste lisible. */
export interface AppJournal {
  /** Les gestes de `log` (core.data.create et update) et leur nom : « Contrat validé » */
  actions: Record<string, string>;
  /** Les champs comparés, dans ses données qui ont un `saleId`. `like` : se lit comme ce champ d'une vente (« lines ») */
  fields: Record<string, { label: string; like?: string }>;
  /** À côté d'un geste sur une vente dont il gardait déjà quelque chose : « Déjà sous contrat. » */
  note?: string;
}
/** Sur chaque vente : un bloc, un geste de plus dans son menu, et le journal */
export interface AppSale {
  label: string;
  file: string;
  /** Ouvre `page` avec le numéro de la vente. `empty` : le nom du geste tant qu'il ne garde rien sur elle */
  menu?: { page: string; label: string; empty?: string };
  journal?: AppJournal;
}

/** Ce que l'assistant peut proposer de faire dans le module : une `action` de server.js, avec ses valeurs */
export interface AppAssistantAction {
  action: string;
  label: string;
  about?: string;
  input: Record<string, ModuleActionField>;
  adminOnly?: boolean;
}

/** Un type de lieu dans les bases ouvertes (Réglages → Sources). Ce qui n'est pas écrit est vide, et il est coché. */
export type AppTarget = Pick<PlaceKindInfo, 'id' | 'label' | 'entityType'> &
  Partial<Omit<PlaceKindInfo, 'id' | 'label' | 'entityType' | 'naf'>> & {
    naf?: { code: string; label?: string; keywords?: string[] }[];
  };
/** Le métier des clients qu'on cherche : leurs types, ce qu'on note sur eux, ce qu'on demande et où on cherche */
export interface AppTrade {
  kinds?: Omit<LeadKind, 'own'>[];
  /** Champs ajoutés à la fiche de chaque client ; avec `ask`, l'IA les remplit */
  fields?: RecordField[];
  fit?: SearchFit;
  columns?: SearchColumn[];
  examples?: string[];
  targets?: AppTarget[];
  exclude?: SearchExclusion[];
}
/** Tel que le registre des modules le lit */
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
  /** Ses pages, son bloc et ses données : pour les administrateurs seulement */
  adminOnly?: boolean;
  pages: AppPage[];
  /** Un bloc sur la page de chaque client ; `tab` : un onglet entier, à côté de ses notes */
  client?: { label: string; file: string; tab?: boolean };
  /** Un bloc sur chaque entreprise trouvée par une recherche, avant qu'elle devienne un client */
  found?: { label: string; file: string };
  clientFields: AppClientField[];
  collections: Record<string, AppCollection>;
  files?: AppFileRules;
  sale?: AppSale;
  assistant: AppAssistantAction[];
  trade?: AppTrade;
  /** Faux : il attend qu'un administrateur l'allume */
  enabledByDefault?: boolean;
  permissions: CorePermission[];
  /** Sites à qui core.http.json peut parler : « api.exemple.com » */
  hosts: string[];
  /** Autres modules dont il lit les données, sans pouvoir y toucher : leur nom d'adresse, « expenses » */
  reads: string[];
  secrets: AppSecret[];
  events: AppEvent[];
  settings: ModuleSetting[];
}

/** Ce qu'un administrateur a accepté */
export interface AppGrant {
  permissions: CorePermission[];
  hosts: string[];
  reads: string[];
}
export const NOTHING: AppGrant = { permissions: [], hosts: [], reads: [] };
/** Ce qui manque encore ; vide : tout est accepté */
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

/** Ce que tout le monde reçoit d'un module en ligne et allumé */
export interface LiveApp {
  id: string;
  version: number;
  /** Livré avec Décroche, et personne ne l'a changé */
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
  /** Traductions de leurs noms, de leurs pages et de leurs réglages, éteints compris */
  texts: LocaleTexts;
  /** Module → ce que le journal en dit, éteints compris */
  journals: Record<string, AppJournal>;
  /** Ceux qui sont livrés avec Décroche */
  shipped: string[];
  /** L'IA peut écrire : la clé de Claude est en place, et la personne est administrateur */
  ai: boolean;
}

/** Livré avec Décroche : tel quel, ou changé ici */
export type ShippedState = 'original' | 'changed';

/** Une ligne de Réglages → Modules */
export interface AppSummary {
  id: string;
  name: string;
  description: string;
  icon: string;
  /** Null : jamais mis en ligne */
  version: number | null;
  enabled: boolean;
  /** Le brouillon n'est plus ce qui est en ligne */
  changed: boolean;
  records: number;
  storedFiles: number;
  /** Null : fait ici */
  shipped: ShippedState | null;
}

export interface AppVersion {
  version: number;
  note: string;
  by: string | null;
  at: string;
  live: boolean;
}

/** Le module ouvert dans l'éditeur */
export interface AppDraft {
  id: string;
  files: AppFiles;
  /** Change à chaque écriture : deux personnes ne s'effacent pas l'une l'autre */
  revision: number;
  manifest: AppManifest | null;
  code: AppCode | null;
  errors: CodeError[];
  /** Droits demandés et pas encore acceptés */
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

/* ---- Demander à l'IA -------------------------------------------------------------------------------------------------- */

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
  /** Envoyée toute seule, parce que l'aperçu s'est arrêté */
  repair: boolean;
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
  | { type: 'text'; text: string }
  | { type: 'step'; label: string }
  /** A file starts being written: what follows replaces it from `from` to `to`, to its end when null */
  | { type: 'file'; path: string; from: number; to: number | null }
  | { type: 'code'; text: string }
  /** With `check`, the AI waits to know what the page looks like (POST seen) */
  | { type: 'draft'; draft: AppDraft; check?: number }
  | { type: 'end'; turn: AppTurn; draft: AppDraft };

/** Le fichier qu'on s'envoie */
export interface AppExport {
  format: 'decroche-module';
  version: 1;
  name: string;
  files: AppFiles;
}
