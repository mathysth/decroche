/**
 * What a module can import from the core on the server side. It is the only door: a module never imports another file
 * from src/server. Add what is missing here rather than working around it.
 */
import { Router } from 'express';

import { config } from '../server/config.js';
export { PACKAGE_ROOT } from '../server/config.js';
import { apiKey } from '../server/services/secrets/index.js';

export { z } from 'zod';
export * from './shared.js';
export { defineServerModule } from '../server/modules/types.js';
/** A migration: keeps on a module that is no longer on by default, where it is already in use */
export { keepEnabled } from '../server/modules/migrations.js';
/** Statuses as they were named before, for the migrations of modules that quote them */
export { RENAMED_STATUSES } from '../server/db/english-values.js';
export type {
  AiStep,
  EmailImage,
  EmailToken,
  ModuleMigration,
  PromptId,
  ServerModule,
} from '../server/modules/types.js';

/* ---- HTTP addresses -------------------------------------------------------------------------------------------------- */

/** Under /api/modules/<id> */
export const createRouter = (): Router => Router();
/** Under /api/leads/:id/modules/<id>: `idParam(req)` gives the client, already checked for this account */
export const createLeadRouter = (): Router => Router({ mergeParams: true });
export {
  BadRequestError,
  idParam,
  parseBody,
  parseId,
  UnauthorizedError,
} from '../server/routes/http.js';
export {
  assertLeadAccess,
  assertLeadsAccess,
  requireAdmin,
} from '../server/services/accounts/access.js';
export { accountOptions } from '../server/services/accounts/store.js';
/** The account making the request; null outside a request */
export { currentUser } from '../server/services/accounts/context.js';
/** Account whose clients are the only ones visible; null for an administrator */
export { salesScope } from '../server/services/accounts/context.js';
/** Full client, to return after an action so the screen updates */
export { leadDetail } from '../server/routes/leads.js';

/* ---- Talking to other modules ------------------------------------------------------------------------ */

export { emit, runHook, service } from '../server/modules/links.js';
/** Remote modules that are on and bring new clients, and what they answer, already checked */
export { askSupplier, leadSuppliers } from '../server/modules/remote.js';

/* ---- The core ------------------------------------------------------------------------------------------------------- */
/** Everything the app can do, method by method: `callCore('clients.list', { … }, caller)` */
export {
  callCore,
  callMethod,
  CORE_METHODS,
  coreMethodsInfo,
  defineMethod,
  MAX_LIST,
  methodInfo,
  type CoreCaller,
  type CoreMethod,
} from '../server/core/index.js';
/** What a module that searches for new clients provides to the core */
export type { SearchEngine } from '../server/core/search.js';
/** Module files: what `core.files` doesn't carry, their content and their deletion along with the module */
export {
  addFile,
  assertMayAdd,
  countFiles,
  eraseFilesOfModule,
  readFile,
} from '../server/services/files/index.js';
/** For the module that creates others: they go into the registry like those in src/modules */
export { setBuiltModules } from '../server/modules/registered.js';
export { isModuleIdFree, setModuleEnabled } from '../server/modules/manage.js';
export { forgetModule } from '../server/modules/state.js';
export { runAsTool, runAsUser } from '../server/services/accounts/context.js';
export { AppError } from '../server/lib/errors.js';

/* ---- Database -------------------------------------------------------------------------------------------------------- */

/** Written with Drizzle; the tables and the functions are in `sdk/database.ts` */
export { db, dbPath, nowIso, transaction, type Database } from '../server/db/index.js';
export { readSetting, writeSetting } from '../server/db/settings.js';
/** Values of the settings declared in your manifest */
export { moduleSettings } from '../server/modules/settings.js';
export { isModuleActive } from '../server/modules/registry.js';

/* ---- Clients --------------------------------------------------------------------------------------------------------- */

export {
  addEvent,
  firstPhoto,
  getLeadRow,
  leadEmails,
  leadIdentifiers,
  leadRecord,
  listLeads,
  parseRecord,
  toSummary,
  updateLead,
  type LeadRow,
} from '../server/db/leads.js';
export { assertContactable } from '../server/db/dnc.js';
export { listStatuses, statusFor, statusLabel } from '../server/db/statuses.js';
export { listTags } from '../server/db/tags.js';
export { listProducts } from '../server/db/products.js';
/** Saved lists of the Clients page, specific to each account */
export { createView, listViews } from '../server/db/views.js';
/** What has been said with them, one line per exchange */
export { leadHistory } from '../server/services/leads/history.js';
/** An email has already been sent, or a sequence is ready or running */
export { hasRealSends, openSequence } from '../server/services/outbox/store.js';

export { readAttachment } from '../server/core/mail.js';
/** Mailboxes of the signed-in person, and theirs only */
export { ownMailboxes } from '../server/services/outbox/own-mail.js';

/* ---- Errors told to the user as they are ------------------------------------------------------------------------------ */

export { ConflictError, NotFoundError } from '../server/lib/errors.js';
export { EmailNotReadyError } from '../server/services/senders/compose.js';

/* ---- Tidy up a text read on a site ------------------------------------------------------------------------------------ */

export { clip, uniqueStrings } from '../server/lib/text.js';
/** Lowercase, without accents or punctuation: to compare names */
export { simplifyText } from '../shared/normalize.js';

/* ---- Tools ----------------------------------------------------------------------------------------------------------- */

/** Downloads a public image or page; refuses internal addresses */
export { fetchImage, readLimited, USER_AGENT } from '../server/services/scraper/fetcher.js';
/** Reads a JSON response from an address typed by someone; the key is never sent to another site */
export { fetchPublicJson, type JsonRequest } from '../server/services/scraper/json.js';
export { checkUrlShape } from '../server/services/scraper/url-safety.js';
/** A background job makes itself known: a backup isn't restored while it is running */
export { beginActivity, watchActivity } from '../server/lib/activity.js';
export { TaskQueue } from '../server/services/jobs/queue.js';
export {
  brandFontCss,
  BrowserMissingError,
  launchBrowser,
} from '../server/services/browser/index.js';
/** The module that describes the data the assistant can read: `ai.tables` */
export { activeTrade, assistantTables, moduleActions } from '../server/modules/registry.js';
/** “My activity”, to add to an instruction given to the AI */
export { businessProfile } from '../server/services/ai-instructions/business.js';
export { businessBlock } from '../shared/business-profile.js';
/** Claude client, for a conversation with tools. Checks the budget before each call and records what it cost. */
export { anthropic, ClaudeError, toClaudeError } from '../server/services/claude.js';
/** Images shown to the AI, and what it is thinking, shown as it comes */
export {
  type AiImage,
  AiImages,
  imagesByTurn,
  messageWith,
  sendImage,
} from '../server/services/ai/images.js';
export { SHOWN_THINKING, thoughts } from '../server/services/ai/thoughts.js';
export { assertBudgetAvailable, recordUsage } from '../server/services/budget/index.js';
/**
 * Your module's API key, reread on each use: the one typed in the app, otherwise the server's. Declare it in `env`,
 * with `inApp: true` so it can be typed in Settings.
 */
export { apiKey };
/** For a secret your module keeps in its own tables; `openSecret` returns null if it has to be typed again */
export { openSecret, sealSecret, secretHint } from '../server/services/secrets/index.js';
/** Claude's key is in place. Never the key. */
export const claudeConfigured = (): boolean => Boolean(apiKey('ANTHROPIC_API_KEY'));
/** Data folder, for what is kept next to the database */
export const dataDir = (): string => config.dataDir;
export const claudeWritingModel = (): string => config.writingModel;
/** For a response with an enforced format, with the model chosen in the settings; budget included */
export { modelFor, structuredCall } from '../server/services/ai/index.js';
export { MAX_RULES } from '../shared/ai-instructions.js';
/** Nothing here uses it anymore: an older private module still imports it, and would no longer start without it */
export { OTHER_THEME_SLUG } from '../server/db/refusal-themes.js';
export { StateError } from '../server/lib/errors.js';
export { insertLead } from '../server/db/leads.js';
export { FetchError, UnsafeUrlError, fetchHtml } from '../server/services/scraper/fetcher.js';
export {
  type CompanyTarget,
  certainCompany,
  findCompany,
} from '../server/services/company/index.js';
export { basePrompt } from '../server/services/ai-instructions/index.js';
export { BudgetExceededError } from '../server/services/budget/index.js';
export {
  type Anchor,
  type LinkScoring,
  selectInternalLinks,
} from '../server/services/scraper/links.js';
export { OpenAiError } from '../server/services/ai/openai.js';
export { seenUrlSet, wasSeen } from '../server/services/ai/seen-urls.js';
export { webAgentCall } from '../server/services/ai/index.js';
export { importRows } from '../server/services/leads/import.js';
export { StatusError } from '../server/db/statuses.js';
export { currentUserId } from '../server/services/accounts/context.js';
export { parsePage } from '../server/services/scraper/page.js';
export { companyByNumber } from '../server/routes/company.js';
export { mailtoUrl } from '../server/services/senders/manual.js';
export { WRITING_RULES, recordFacts } from '../server/services/writer/prompts.js';
export { systemPrompt } from '../server/services/ai-instructions/index.js';
export { isWonByModule } from '../server/modules/registry.js';
export { textLanguage } from '../server/services/writer/language.js';
export { blockingReasons } from '../server/db/dnc.js';
export { emailToWrite } from '../server/services/senders/compose.js';
export { roleOf } from '../server/db/statuses.js';
export { costUsd } from '../server/services/budget/pricing.js';

/* ---- Sales and documents ------------------------------------------------------------------------------------------------ */

export { getSale } from '../server/db/sales.js';
/** Performs an action on a sale and writes it to the audit log, both or neither */
export { auditedSale } from '../server/services/sales/audited.js';
export { Day, today } from '../server/routes/sale-fields.js';
export { escapeHtml } from '../server/services/outbox/message.js';
export {
  type DncRule,
  type KnownLead,
  describeRule,
  findDuplicate,
  identifiersOf,
  matchDoNotContact,
} from '../server/lib/matching.js';
export { dncRules } from '../server/db/dnc.js';
export { changedWebsites, parseWebsiteChange } from '../server/routes/websites.js';
export { parseSalesPlan } from '../server/routes/sales.js';
export { checkSiret, registryStatus, searchCompanyByName } from '../server/services/siret/index.js';
export { HttpError, fetchJson, throttled, withRetry } from '../server/lib/http-client.js';
export { probeUrl } from '../server/services/scraper/fetcher.js';
export { changeWebsites, parseWebsites } from '../server/lib/websites.js';
export { FOLLOWED_BY_TEAM, type ParamGuard } from '../server/services/accounts/access.js';
export { modelSettingsResponse, providerAvailability } from '../server/services/ai/settings.js';
export { isLiveLead, knownLeadPlaces, knownLeads, leadsByEmail } from '../server/db/leads.js';
export { excludedReason, searchTargets } from '../server/services/search-targets.js';
export { type TokenUsage, webSearchUsd } from '../server/services/budget/pricing.js';
export { normalizeSourceUrl } from '../server/services/ai/seen-urls.js';
export { SearchCapSchema } from '../server/services/settings/schema.js';
export { currentSettings } from '../server/services/settings/index.js';
export { providerLabel } from '../server/services/ai/model-choice.js';
export type { SearchQueryResult } from '../server/services/ai/web-content.js';
export { searchCostByProvider } from '../server/services/budget/index.js';
export { ForbiddenError } from '../server/routes/http.js';
export { toStrictJsonSchema } from '../server/services/ai/openai-logic.js';
