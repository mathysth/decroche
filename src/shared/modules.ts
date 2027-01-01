/**
 * Module contract, shared by the server, the interface and remote modules. The core tracks clients; everything that
 * depends on a specific trade or product lives in a module, which you turn on and off in one click. Guide:
 * docs/modules/. What modules say to each other is in module-links.ts.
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

/** Lowercase, digits and hyphens: used as the address, folder and key in the database */
const MODULE_ID = /^[a-z][a-z0-9-]{1,39}$/;
/** Taken by the core's addresses (/api/modules/admin…) */
const RESERVED = new Set(['admin', 'enabled', 'core']);
export const isModuleId = (id: string): boolean => MODULE_ID.test(id) && !RESERVED.has(id);

export interface ModuleEnvVar {
  name: string;
  /** What it is for, in one sentence */
  description: string;
  /** Without it, the module can't work */
  required: boolean;
  /** API key that each person types in Settings → Models and budget; read with `apiKey` (sdk/server) */
  inApp?: boolean;
}

export interface ModuleEventInfo {
  /** “<module>.<nom>”; no longer changes once published */
  name: string;
  /** When it is sent, in one sentence */
  about: string;
  /** Remote modules receive it too: nothing private in `data` */
  remote?: boolean;
}

/** Identity card of a module, the same for a code folder and for a remote module */
export interface ModuleManifest {
  id: string;
  name: string;
  /** What it brings, in one sentence */
  description: string;
  version: string;
  author?: string;
  /**
   * The menu space where its pages go: `prospect` find clients, `follow` follow the ones you have, `sell` sell and get
   * paid, `manage` run things. Without it, they are in “All”, and each person puts them where they want.
   */
  category?: SpaceCategory;
  /** Other modules it needs: they must be enabled too */
  requires?: readonly string[];
  /** Other modules it works with if they are enabled: it also works without them */
  uses?: readonly string[];
  /** What it announces to other modules with `emit` */
  events?: readonly ModuleEventInfo[];
  /** Before any choice by an administrator; false by default */
  enabledByDefault?: boolean;
  /** It is part of the app: it can't be turned off */
  always?: boolean;
  env?: readonly ModuleEnvVar[];
  /** Settings to fill in under Settings → Modules, without writing any interface. No secrets: see `env`. */
  settings?: readonly ModuleSetting[];
  /** Types of establishments it brings (see shared/trade.ts) */
  leadKinds?: readonly LeadKind[];
  /** Fields added to each client's record, without writing any interface */
  recordFields?: readonly RecordField[];
  /** What a client search asks for in addition */
  search?: {
    fit?: SearchFit;
    columns?: readonly SearchColumn[];
    /** Requests offered in Find */
    examples?: readonly string[];
    /** Types of venues offered in Settings → Sources, and what each open database calls them */
    targets?: readonly PlaceKindInfo[];
    /** What we discard from an open database before checking it */
    exclude?: readonly SearchExclusion[];
  };
}

/* ---- Blocks to show on a client's record -------------------------------------------------------------------------- */

export const BLOCK_TONES = ['neutral', 'ok', 'warn', 'danger'] as const;
export type BlockTone = (typeof BLOCK_TONES)[number];

/** Described, never HTML: the app decides how to display it, and nothing executable gets through */
export type BlockItem =
  | { type: 'text'; text: string }
  | { type: 'field'; label: string; value: string }
  | { type: 'badge'; text: string; tone?: BlockTone }
  | { type: 'link'; label: string; url: string };

export interface BlockAction {
  id: string;
  label: string;
  /** Question asked before acting */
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
/** What modules answer for a client; a broken module doesn't stop the others */
export interface LeadBlocksResponse {
  blocks: ModuleLeadBlock[];
  errors: { moduleId: string; name: string; message: string }[];
}

/* ---- Assistant ----------------------------------------------------------------------------------------------------- */

/** A table the assistant can read, in an in-memory copy. Nothing secret: everything in it can be repeated. */
export interface AssistantTable {
  /** Lowercase and underscores */
  name: string;
  /** For the AI: `ma_table(client_id, prix) : ce que ça contient` */
  about: string;
  /**
   * Query on the real database, under the name `app`. A column that refers to a client goes through `$MINE(colonne)` in
   * the WHERE: a salesperson only reads their own, and a deleted client is no longer there. `$ME(colonne)`: the column
   * refers to an account, and a salesperson only reads their own.
   */
  sql: string;
  adminOnly?: boolean;
}

/* ---- What the assistant can suggest doing in a module ------------------------------------------------------------- */

/** A value to fill in, as it reads before the click */
export interface ModuleActionField {
  label: string;
  /** For the AI: what to put in it */
  about?: string;
  /** money: in cents. date: YYYY-MM-DD. client: its id, checked as everywhere else. */
  format?: 'money' | 'date' | 'client';
  /** Value → its name on screen */
  choices?: Record<string, string>;
  optional?: boolean;
}
export interface ModuleActionInfo {
  /** The module, and the name of the action within it */
  module: string;
  action: string;
  /** “Record an expense” */
  label: string;
  about?: string;
  input: Record<string, ModuleActionField>;
  adminOnly?: boolean;
  /** Where to see the result, in the app */
  to?: string;
}

/* ---- Remote modules ----------------------------------------------------------------------------------------------- */

/** What a remote module can receive or do: accepted once by an administrator */
export const MODULE_PERMISSIONS = [
  'lead:read',
  'lead:contact',
  'lead:blocks',
  'events',
  'leads:supply',
] as const;
export type ModulePermission = (typeof MODULE_PERMISSIONS)[number];

/** Client as a remote module receives it; contact details require `lead:contact` */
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

/** What we ask of a remote module that brings new clients (`leads:supply`) */
export interface LeadSupplyQuery {
  /** What we're looking for, one trade per word: “garage”, “carrosserie” */
  queries: string[];
  city: string;
  /** Country code, two letters */
  country: string | null;
  latitude: number;
  longitude: number;
  /** Around this point, in metres */
  radius: number;
  /** West, south, east, north, in degrees */
  bbox: [number, number, number, number];
  /** At most this many clients in the response */
  limit: number;
}
/** A client brought in. Only the name is required; what isn't known is null, or missing. */
export interface SuppliedLead {
  name: string;
  /** Always the same for the same client */
  externalId?: string | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  /** On one line */
  address?: string | null;
  postcode?: string | null;
  city?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  siret?: string | null;
  category?: string | null;
  closed?: boolean;
  /** Their page on your side, public */
  url?: string | null;
}

/* ---- Settings → Modules page ------------------------------------------------------------------------------------- */

export interface ModuleInfo {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string | null;
  /** `built`: written in the app */
  source: 'code' | 'built' | 'remote';
  enabled: boolean;
  always: boolean;
  requires: string[];
  /** Enabled modules that would stop without it */
  requiredBy: string[];
  /** Installed modules it works with, without needing them */
  uses: string[];
  /** Environment variables that are required and missing */
  missingEnv: ModuleEnvVar[];
  settings: ModuleSetting[];
  values: ModuleSettingValues;
  /** The module couldn't load or respond */
  error: string | null;
  /** Remote module: its address and what it is allowed to do */
  url: string | null;
  permissions: ModulePermission[];
  /** New permissions requested by its latest version, to accept */
  pendingPermissions: ModulePermission[];
}

/** Read in the interface to know what is enabled, before showing anything */
export interface EnabledModules {
  enabled: string[];
  /** Each module's own state, for its interface (configuration present or not…) */
  status: Record<string, unknown>;
  /** Values of their settings */
  settings: Record<string, ModuleSettingValues>;
  /** Menu space each one chose in its manifest */
  categories: Record<string, SpaceCategory>;
  /** At least one module, local or remote, has blocks to show on a client's record */
  blocks: boolean;
  /** Types of establishments, fields and questions brought by the enabled modules */
  trade: Trade;
}

/** A module's simple values for the client list (column, sort) */
export type ModuleFacts = Record<
  string,
  string | number | boolean | null | readonly (string | number)[]
>;
