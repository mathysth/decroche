/**
 * Un module écrit dans l'application : des fichiers (`module.json`, des pages, un fichier serveur), un brouillon où l'on
 * travaille, et des versions mises en ligne. Il ne voit que le core.
 */
import type {
  AppCode,
  CorePermission,
  LocaleTexts,
  ModuleSetting,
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

export interface AppPage {
  /** La fin de son adresse : « » pour la première, « stats » pour /m/<module>/stats */
  path: string;
  label: string;
  file: string;
  icon?: string;
  /** Faux : elle s'ouvre depuis une autre page, pas depuis le menu */
  menu?: boolean;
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
/** Qui, depuis une page : tout le monde sans rien dire, un administrateur, ou celui qui l'a ajoutée (et un administrateur) */
export type AppWho = 'admin' | 'author';
/** Ce qu'on dit d'une sorte de donnée. `server.js` n'est pas tenu par `update` et `remove` : c'est lui qui vérifie. */
export interface AppCollection {
  /** Pour l'assistant et l'IA qui écrit d'autres modules */
  about?: string;
  update?: AppWho;
  remove?: AppWho;
}

/** `module.json` */
export interface AppManifest {
  name: string;
  description: string;
  icon: string;
  category?: SpaceCategory;
  /** Ses pages, son bloc et ses données : pour les administrateurs seulement */
  adminOnly?: boolean;
  pages: AppPage[];
  /** Un bloc sur la page de chaque client */
  client?: { label: string; file: string };
  /** Un bloc sur chaque entreprise trouvée par une recherche, avant qu'elle devienne un client */
  found?: { label: string; file: string };
  clientFields: AppClientField[];
  collections: Record<string, AppCollection>;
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
  name: string;
  icon: string;
  category: SpaceCategory | null;
  pages: AppPage[];
  client: { label: string } | null;
  found: { label: string } | null;
  clientFields: AppClientField[];
}
export interface BuilderStatus {
  apps: LiveApp[];
  /** Traductions de leurs noms, de leurs pages et de leurs réglages, éteints compris */
  texts: LocaleTexts;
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

export type TurnState = 'running' | 'done' | 'stopped' | 'failed';
export interface AppTurn {
  id: number;
  request: string;
  /** Envoyée toute seule, parce que l'aperçu s'est arrêté */
  repair: boolean;
  answer: string;
  steps: string[];
  state: TurnState;
  error: string | null;
  costUsd: number;
  at: string;
}
export type BuildEvent =
  | { type: 'start'; turnId: number }
  | { type: 'text'; text: string }
  | { type: 'step'; label: string }
  | { type: 'draft'; draft: AppDraft }
  | { type: 'end'; turn: AppTurn; draft: AppDraft };

/** Le fichier qu'on s'envoie */
export interface AppExport {
  format: 'decroche-module';
  version: 1;
  name: string;
  files: AppFiles;
}
