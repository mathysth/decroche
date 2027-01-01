/**
 * What a module can plug in on the server side. Everything is optional except the manifest. The core calls these entry
 * points only when the module is on; it knows no module by name.
 */
import type { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';

import type { AiMoment, AiPromptId } from '../../shared/ai-instructions.js';
import type { ModuleEvent, ModuleHooks, ModuleListeners } from '../../shared/module-links.js';
import type {
  AssistantTable,
  LeadBlock,
  ModuleActionInfo,
  ModuleFacts,
  ModuleManifest,
} from '../../shared/modules.js';
import type { EmailContext } from '../../shared/outbox.js';
import type { LeadKind } from '../../shared/trade.js';
import type { QuoteSeller, SalePayment, SaleSchedule } from '../../shared/sales.js';
import type { SearchEngine } from '../core/search.js';
import type { EmailKind, LeadRecord, PlaceKindInfo, TextLanguage } from '../../shared/types.js';

/** A step run only once per database, in array order. Once published, it never changes: a new one is added. */
export type ModuleMigration = string | ((database: DatabaseSync) => void);

/** Replaceable base AI texts: those of “AI instructions”, and the helpers that have no setting */
export type PromptId = AiPromptId | 'improve_request' | (string & {});

/** A client list filter, for the search written to the AI. Same `key` as the interface's (`filters`). */
export interface AiFilter {
  key: string;
  /** What it selects: “competitors the client is with” */
  about: string;
  /** `scope`: account whose clients are the only ones seen; null for an administrator */
  options: (scope: number | null) => { id: number | string; name: string }[];
}

/** An AI step specific to the module, with its settings in “AI instructions”. Read with `systemPrompt(id)`. */
export interface AiStep {
  /** Kept with your instructions: it no longer changes */
  id: string;
  /** In English; write “in the user’s language” where it writes for people (services/ai-instructions/language.ts) */
  base: string;
  /** Instructions drawn from your choices are added afterwards */
  learnedRules?: boolean;
  /** Where to file it in the page: when you call, when the AI writes, searches, reads or takes stock */
  moment: AiMoment;
  label: string;
  text: string;
  /** A possible instruction, shown in the empty field */
  example: string;
}

export interface EmailToken {
  /** Placeholder written in the text: `{{page_link}}` */
  token: string;
  /** Real value, requested at send time. Throws EmailNotReadyError if the email cannot go out. */
  resolve: (leadId: number) => string | Promise<string>;
  /** For the AI writing an email: what this link gives. Null: not usable for this client. */
  about?: (leadId: number) => string | null;
}

/** Image slipped into the first email of an automatic sequence */
export interface EmailImage {
  url: string;
  width: number;
  height: number;
  linkUrl: string | null;
  alt: Record<TextLanguage, string>;
}

export interface ServerModule {
  manifest: ModuleManifest;
  /** Steps on its data. Its tables are in `schema.ts` and `pnpm db:generate` writes what creates them. */
  migrations?: readonly ModuleMigration[];
  /** How many of these steps are from before Drizzle and built tables: a fixed number, which never changes */
  stepsBeforeDrizzle?: number;
  /** Under /api/modules/<id>, behind the session and CSRF protection */
  routes?: Router;
  /**
   * Under /api/leads/:id/modules/<id>, once it has been checked that the account has access to this client (see
   * leadRouter)
   */
  leadRoutes?: Router;
  lead?: {
    /** Client data for the module's interface: `lead.modules.<id>` */
    detail?: (leadId: number) => unknown;
    /** Simple values for the list: `lead.facts.<id>`. Called for each client: one indexed read at most. */
    facts?: (leadId: number) => ModuleFacts | null;
    /** Before showing their record: refresh what expires. Must never block for long or throw. */
    beforeOpen?: (leadId: number) => Promise<void>;
    /** Before permanently deleting it, 30 days after its deletion: remove what is kept elsewhere */
    beforeDelete?: (leadId: number) => Promise<void>;
    /**
     * They are already a client thanks to this module: tracking no longer changes their stage or follows up with them
     */
    isWon?: (leadId: number) => boolean;
    /** Blocks shown on their record without writing an interface */
    blocks?: (leadId: number) => LeadBlock[] | Promise<LeadBlock[]>;
    /** Their score out of 100, for the “Score” column and sorting. Called for each client: one indexed read at most. */
    score?: (leadId: number) => number | null;
    /** Button of one of these blocks */
    runAction?: (leadId: number, actionId: string) => void | Promise<void>;
  };
  /** What the module adds to a sale */
  sale?: {
    /** For its interface: `sale.modules.<id>`. Called for each sale: one indexed read at most. */
    detail?: (saleId: number) => unknown;
    /** Agreed payment dates: they say what is due instead of the simple calculation. `asOf`: YYYY-MM-DD */
    schedule?: (saleId: number, payments: SalePayment[], asOf: string) => SaleSchedule | null;
    /**
     * Its values, compared before and after each action for the log, and what should be noted alongside. Called even
     * when off: the log loses nothing. Their names are in the module's interface (`journal`).
     */
    audited?: (saleId: number) => {
      values: Record<string, unknown>;
      marks?: Record<string, unknown>;
    } | null;
  };
  ai?: {
    /** Replace the core's neutral texts; your instructions and rewrites still come after */
    prompts?: Partial<Record<PromptId, string>>;
    /** Steps added by the module: their text and settings in “AI instructions” */
    steps?: readonly AiStep[];
    /** Filters that the client list's written search can set */
    filters?: readonly AiFilter[];
    /** Role of each email depending on the situation */
    emailBrief?: (kind: EmailKind, context: EmailContext) => string;
    /** Last touch-up of a proposed email (a forgotten mandatory link…) */
    finishEmail?: (body: string) => string;
    /**
     * Learned instructions, added after the steps that read them (`learnedRules`), and the page where they are
     * corrected
     */
    learnedRules?: { list: () => string[]; page: string };
    /** A call has just cost a search money. Called even when off: what is still running is still paid for. */
    spent?: (cost: { searchId: number; usd: number; eur: number; webSearches: number }) => void;
    /** What we know about the client, added to what the AI reads to write */
    recordFacts?: (record: LeadRecord) => Record<string, unknown>;
    /** Module data the assistant can read to answer */
    tables?: readonly AssistantTable[];
    /**
     * What the assistant can offer to do here. Nothing happens before a click; `run` then runs with the person's
     * account, and checks its permissions like a route.
     */
    actions?: readonly (Omit<ModuleActionInfo, 'module'> & {
      run: (input: Record<string, unknown>) => Promise<unknown>;
    })[];
  };
  search?: {
    /** It looks for new clients: `core.search` goes through it */
    engine?: SearchEngine;
  };
  /**
   * Venue types written in the module's settings and kept in its tables: the type, and where to find it in the open
   * databases. Reread on each use: keep them in memory. Those in the manifest are fixed.
   */
  businessTypes?: () => readonly { kind: LeadKind; target: PlaceKindInfo }[];
  email?: {
    tokens?: readonly EmailToken[];
    image?: (leadId: number) => EmailImage | null;
  };
  /** Sort orders its interface adds to the client list: the AI search can choose them */
  sorts?: readonly { key: string; description: string }[];
  /** Columns added to the full client export */
  exportColumns?: readonly {
    header: string;
    value: (leadId: number) => string | number | null | undefined;
  }[];
  /** Values suggested as long as nothing is set */
  defaults?: { senderName?: string; seller?: Partial<QuoteSeller> };
  /** Reacts to what the core or another module announces */
  on?: ModuleListeners;
  /** Everything that is announced, whatever the name: to forward it. Otherwise, `on`. */
  onAny?: (event: ModuleEvent) => void | Promise<void>;
  /** Functions lent to other modules. They run for the current account: check its permissions like a route. */
  services?: Partial<DecrocheServices>;
  /** Completes a value from another module */
  hooks?: ModuleHooks;
  /** The very first account was just created: what the module kept without an author becomes theirs. Called even when off. */
  firstAccount?: (userId: number) => void;
  /** At startup, database open; called only if the module is on */
  start?: (log: (message: string) => void) => void;
  /**
   * At startup and after a restore: the database may contain a job started by a server that no longer exists. Also
   * called when the module is off.
   */
  resume?: () => void;
  /**
   * State read by the module's interface (`moduleStatus('<id>')`): whether configuration is present or not… Never a
   * secret.
   */
  status?: () => unknown;
}

/** Keeps the types without changing anything: `export default defineServerModule({ … })` */
export function defineServerModule(module: ServerModule): ServerModule {
  return module;
}
