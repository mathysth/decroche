/**
 * Contrat des modules, partagé par le serveur, l'interface et les modules distants. Le noyau suit des clients ;
 * tout ce qui dépend d'un métier ou d'un produit précis vit dans un module, qu'on allume et qu'on éteint en un clic.
 * Guide : docs/modules/.
 * Ce que les modules se disent entre eux est dans module-links.ts.
 */

import type { ModuleSetting, ModuleSettingValues } from './module-settings.js';
import type { SpaceCategory } from './spaces.js';
import type {
  LeadKind,
  RecordField,
  SearchColumn,
  SearchExclusion,
  SearchFit,
  Trade,
} from './trade.js';
import type { PlaceKindInfo } from './types.js';

/** Minuscules, chiffres et tirets : sert d'adresse, de dossier et de clé dans la base */
const MODULE_ID = /^[a-z][a-z0-9-]{1,39}$/;
/** Pris par les adresses du noyau (/api/modules/admin…) */
const RESERVED = new Set(['admin', 'enabled', 'core']);
export const isModuleId = (id: string): boolean => MODULE_ID.test(id) && !RESERVED.has(id);

export interface ModuleEnvVar {
  name: string;
  /** À quoi elle sert, en une phrase */
  description: string;
  /** Sans elle, le module ne peut pas travailler */
  required: boolean;
  /** Clé d'API que chacun tape dans Réglages → Modèles et budget ; se lit avec `apiKey` (sdk/server) */
  inApp?: boolean;
}

export interface ModuleEventInfo {
  /** « <module>.<nom> » ; ne change plus une fois publié */
  name: string;
  /** Quand il part, en une phrase */
  about: string;
  /** Les modules distants le reçoivent aussi : rien de privé dans `data` */
  remote?: boolean;
}

/** Carte d'identité d'un module, la même pour un dossier de code et pour un module distant */
export interface ModuleManifest {
  id: string;
  name: string;
  /** Ce que ça apporte, en une phrase */
  description: string;
  version: string;
  author?: string;
  /**
   * L'espace du menu où vont ses pages : `prospect` trouver des clients, `follow` suivre ceux qu'on a, `sell` vendre et
   * encaisser, `manage` piloter. Sans lui, elles sont dans « Tout », et chacun les range où il veut.
   */
  category?: SpaceCategory;
  /** Autres modules dont il a besoin : ils doivent être allumés aussi */
  requires?: readonly string[];
  /** Autres modules avec qui il s'entend s'ils sont allumés : il marche aussi sans eux */
  uses?: readonly string[];
  /** Ce qu'il annonce aux autres modules avec `emit` */
  events?: readonly ModuleEventInfo[];
  /** Avant tout choix d'un administrateur ; faux par défaut */
  enabledByDefault?: boolean;
  /** Il fait partie de l'application : il ne s'éteint pas */
  always?: boolean;
  env?: readonly ModuleEnvVar[];
  /** Réglages à remplir dans Réglages → Modules, sans écrire d'interface. Pas de secret : voir `env`. */
  settings?: readonly ModuleSetting[];
  /** Types d'établissements qu'il apporte (voir shared/trade.ts) */
  leadKinds?: readonly LeadKind[];
  /** Champs ajoutés à la fiche de chaque client, sans écrire d'interface */
  recordFields?: readonly RecordField[];
  /** Ce qu'une recherche de clients demande en plus */
  search?: {
    fit?: SearchFit;
    columns?: readonly SearchColumn[];
    /** Demandes proposées dans Trouver */
    examples?: readonly string[];
    /** Types de lieux proposés dans Réglages → Sources, et comment chaque base ouverte les appelle */
    targets?: readonly PlaceKindInfo[];
    /** Ce qu'on écarte d'une base ouverte avant de le vérifier */
    exclude?: readonly SearchExclusion[];
  };
}

/* ---- Blocs à afficher sur la fiche d'un client -------------------------------------------------------------------- */

export const BLOCK_TONES = ['neutral', 'ok', 'warn', 'danger'] as const;
export type BlockTone = (typeof BLOCK_TONES)[number];

/** Décrit, jamais du HTML : l'application décide de l'affichage, et rien d'exécutable ne passe */
export type BlockItem =
  | { type: 'text'; text: string }
  | { type: 'field'; label: string; value: string }
  | { type: 'badge'; text: string; tone?: BlockTone }
  | { type: 'link'; label: string; url: string };

export interface BlockAction {
  id: string;
  label: string;
  /** Question posée avant d'agir */
  confirm?: string;
}

export interface LeadBlock {
  id: string;
  title: string;
  items: BlockItem[];
  actions?: BlockAction[];
}
export interface ModuleLeadBlock extends LeadBlock {
  moduleId: string;
}
/** Ce que répondent les modules pour un client ; un module en panne n'empêche pas les autres */
export interface LeadBlocksResponse {
  blocks: ModuleLeadBlock[];
  errors: { moduleId: string; name: string; message: string }[];
}

/* ---- Assistant ----------------------------------------------------------------------------------------------------- */

/** Une table que l'assistant peut lire, dans une copie en mémoire. Rien de secret : tout ce qui y est peut être répété. */
export interface AssistantTable {
  /** Minuscules et tirets bas */
  name: string;
  /** Pour l'IA : `ma_table(client_id, prix) : ce que ça contient` */
  about: string;
  /**
   * Requête sur la vraie base, sous le nom `app`. Une colonne qui désigne un client passe par `$MINE(colonne)` dans le
   * WHERE : un commercial ne lit que les siens, et un client supprimé n'y est plus. `$ME(colonne)` : la colonne désigne un
   * compte, et un commercial ne lit que le sien.
   */
  sql: string;
  adminOnly?: boolean;
}

/* ---- Ce que l'assistant peut proposer de faire dans un module ----------------------------------------------------- */

/** Une valeur à remplir, telle qu'elle se lit avant le clic */
export interface ModuleActionField {
  label: string;
  /** Pour l'IA : ce qu'on y met */
  about?: string;
  /** money : en centimes. date : AAAA-MM-JJ. client : son numéro, vérifié comme partout. */
  format?: 'money' | 'date' | 'client';
  /** Valeur → son nom à l'écran */
  choices?: Record<string, string>;
  optional?: boolean;
}
export interface ModuleActionInfo {
  /** Le module, et le nom de l'action chez lui */
  module: string;
  action: string;
  /** « Noter une dépense » */
  label: string;
  about?: string;
  input: Record<string, ModuleActionField>;
  adminOnly?: boolean;
  /** Où voir le résultat, dans l'application */
  to?: string;
}

/* ---- Modules distants --------------------------------------------------------------------------------------------- */

/** Ce qu'un module distant peut recevoir ou faire : accepté une fois par un administrateur */
export const MODULE_PERMISSIONS = [
  'lead:read',
  'lead:contact',
  'lead:blocks',
  'events',
  'leads:supply',
] as const;
export type ModulePermission = (typeof MODULE_PERMISSIONS)[number];

/** Client tel qu'un module distant le reçoit ; les coordonnées demandent `lead:contact` */
export interface RemoteLead {
  id: number;
  name: string | null;
  city: string | null;
  website: string | null;
  status: string;
  emails?: string[];
  phones?: string[];
  contactName?: string | null;
}

/** Ce qu'on demande à un module distant qui apporte de nouveaux clients (`leads:supply`) */
export interface LeadSupplyQuery {
  /** Ce qu'on cherche, un métier par mot : « garage », « carrosserie » */
  queries: string[];
  city: string;
  /** Code pays, deux lettres */
  country: string | null;
  latitude: number;
  longitude: number;
  /** Autour de ce point, en mètres */
  radius: number;
  /** Ouest, sud, est, nord, en degrés */
  bbox: [number, number, number, number];
  /** Autant de clients au plus dans la réponse */
  limit: number;
}
/** Un client apporté. Seul le nom est obligatoire ; ce qu'on ne sait pas vaut null, ou manque. */
export interface SuppliedLead {
  name: string;
  /** Toujours le même pour le même client */
  externalId?: string | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  /** Sur une ligne */
  address?: string | null;
  postcode?: string | null;
  city?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  siret?: string | null;
  category?: string | null;
  closed?: boolean;
  /** Sa page chez toi, publique */
  url?: string | null;
}

/* ---- Page Réglages → Modules ------------------------------------------------------------------------------------- */

export interface ModuleInfo {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string | null;
  /** `built` : écrit dans l'application */
  source: 'code' | 'built' | 'remote';
  enabled: boolean;
  always: boolean;
  requires: string[];
  /** Modules allumés qui s'arrêteraient sans lui */
  requiredBy: string[];
  /** Modules installés avec qui il s'entend, sans en avoir besoin */
  uses: string[];
  /** Variables d'environnement obligatoires et absentes */
  missingEnv: ModuleEnvVar[];
  settings: ModuleSetting[];
  values: ModuleSettingValues;
  /** Le module n'a pas pu se charger ou répondre */
  error: string | null;
  /** Module distant : son adresse et ce qu'il a le droit de faire */
  url: string | null;
  permissions: ModulePermission[];
  /** Nouveaux droits demandés par sa dernière version, à accepter */
  pendingPermissions: ModulePermission[];
}

/** Lu dans l'interface pour savoir ce qui est allumé, avant d'afficher quoi que ce soit */
export interface EnabledModules {
  enabled: string[];
  /** État propre à chaque module, pour son interface (configuration présente ou non…) */
  status: Record<string, unknown>;
  /** Valeurs de leurs réglages */
  settings: Record<string, ModuleSettingValues>;
  /** Espace du menu que chacun a choisi dans son manifeste */
  categories: Record<string, SpaceCategory>;
  /** Au moins un module, d'ici ou distant, a des blocs à montrer sur la fiche d'un client */
  blocks: boolean;
  /** Types d'établissements, champs et questions apportés par les modules allumés */
  trade: Trade;
}

/** Valeurs simples d'un module pour la liste des clients (colonne, tri) */
export type ModuleFacts = Record<
  string,
  string | number | boolean | null | readonly (string | number)[]
>;
