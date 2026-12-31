/**
 * Ce qu'un module peut importer du noyau côté serveur. C'est la seule porte : un module n'importe jamais un autre
 * fichier de src/server. Ajoute ici ce qui manque plutôt que de contourner.
 */
import { Router } from 'express';

import { config } from '../server/config.js';
export { PACKAGE_ROOT } from '../server/config.js';
import { apiKey } from '../server/services/secrets/index.js';

export { z } from 'zod';
export * from './shared.js';
export { defineServerModule } from '../server/modules/types.js';
/** Une migration : garde allumé un module qui ne l'est plus d'office, là où l'on s'en sert déjà */
export { keepEnabled } from '../server/modules/migrations.js';
export type {
  AiStep,
  Refusal,
  EmailImage,
  EmailToken,
  ModuleMigration,
  PromptId,
  RecordExtractor,
  ServerModule,
} from '../server/modules/types.js';

/* ---- Adresses HTTP --------------------------------------------------------------------------------------------------- */

/** Sous /api/modules/<id> */
export const createRouter = (): Router => Router();
/** Sous /api/leads/:id/modules/<id> : `idParam(req)` donne le client, déjà vérifié pour ce compte */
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
/** Le compte qui fait la demande ; null hors d'une demande */
export { currentUser } from '../server/services/accounts/context.js';
/** Compte dont on ne voit que les clients ; null pour un administrateur */
export { salesScope } from '../server/services/accounts/context.js';
/** Client complet, à renvoyer après une action pour que l'écran se mette à jour */
export { leadDetail } from '../server/routes/leads.js';

/* ---- Parler aux autres modules ----------------------------------------------------------------------- */

export { emit, runHook, service } from '../server/modules/links.js';
/** Modules distants allumés qui apportent de nouveaux clients, et ce qu'ils répondent, déjà vérifié */
export { askSupplier, leadSuppliers } from '../server/modules/remote.js';

/* ---- Le core -------------------------------------------------------------------------------------------------------- */
/** Tout ce que l'application sait faire, méthode par méthode : `callCore('clients.list', { … }, caller)` */
export {
  callCore,
  callMethod,
  CORE_METHODS,
  coreMethodsInfo,
  defineMethod,
  methodInfo,
  type CoreCaller,
  type CoreMethod,
} from '../server/core/index.js';
/** Pour le module qui en fait naître d'autres : ils entrent dans le registre comme ceux de src/modules */
export { setBuiltModules } from '../server/modules/registered.js';
export { isModuleIdFree, setModuleEnabled } from '../server/modules/manage.js';
export { forgetModule } from '../server/modules/state.js';
export { runAsTool, runAsUser } from '../server/services/accounts/context.js';
export { AppError } from '../server/lib/errors.js';

/* ---- Base ------------------------------------------------------------------------------------------------------------ */

export { db, dbPath, nowIso, transaction } from '../server/db/index.js';
export { readSetting, writeSetting } from '../server/db/settings.js';
/** Valeurs des réglages déclarés dans ton manifeste */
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
/** Listes gardées de la page Clients, propres à chaque compte */
export { createView, listViews } from '../server/db/views.js';
/** Ce qui s'est dit avec lui, une ligne par échange */
export { leadHistory } from '../server/services/leads/history.js';
/** Un e-mail est déjà parti, ou une séquence est prête ou en cours */
export { hasRealSends, openSequence } from '../server/services/outbox/store.js';

/** Boîtes de la personne connectée, et d'elle seule : les lire, y répondre */
export {
  inOwnMailbox,
  ownMailboxes,
  sendOwnReply,
  type OwnFolder,
  type OwnMailbox,
} from '../server/services/outbox/own-mail.js';
/** Rattacher un message reçu à un client, revenir en arrière, et retrouver ceux qui l'ont été */
export {
  attachReceived,
  detachReceived,
  leadByMessageId,
  type Attached,
  type ReceivedMail,
} from '../server/services/outbox/attach.js';
/** Ouvertures d'e-mails partis d'ici, par Message-ID */
export { openLog, opensByMessageId } from '../server/services/outbox/tracking.js';

/* ---- Erreurs dites à l'utilisateur telles quelles --------------------------------------------------------------------- */

export { ConflictError, NotFoundError } from '../server/lib/errors.js';
export { EmailNotReadyError } from '../server/services/senders/compose.js';

/* ---- Remettre au propre un texte lu sur un site ----------------------------------------------------------------------- */

export { clip, uniqueStrings } from '../server/lib/text.js';
/** Minuscules, sans accent ni ponctuation : pour comparer des noms */
export { simplifyText } from '../shared/normalize.js';

/* ---- Outils ---------------------------------------------------------------------------------------------------------- */

/** Télécharge une image ou une page publique ; refuse les adresses internes */
export { fetchImage, readLimited, USER_AGENT } from '../server/services/scraper/fetcher.js';
/** Lit une réponse JSON à une adresse tapée par quelqu'un ; la clé ne part jamais vers un autre site */
export { fetchPublicJson, type JsonRequest } from '../server/services/scraper/json.js';
export { checkUrlShape } from '../server/services/scraper/url-safety.js';
/** Un travail en arrière-plan se signale : on ne restaure pas une sauvegarde pendant qu'il tourne */
export { beginActivity, watchActivity } from '../server/lib/activity.js';
export { TaskQueue } from '../server/services/jobs/queue.js';
export {
  brandFontCss,
  BrowserMissingError,
  launchBrowser,
} from '../server/services/browser/index.js';
/** Le module qui décrit les données que l'assistant peut lire : `ai.tables` */
export { activeTrade, assistantTables } from '../server/modules/registry.js';
/** « Mon activité », à ajouter à une consigne donnée à l'IA */
export { businessProfile } from '../server/services/ai-instructions/business.js';
export { businessBlock } from '../shared/business-profile.js';
/** Client Claude, pour une conversation avec outils. Vérifie le budget avant chaque appel et note ce qu'il a coûté. */
export { anthropic, ClaudeError, toClaudeError } from '../server/services/claude.js';
export { assertBudgetAvailable, recordUsage } from '../server/services/budget/index.js';
/**
 * Clé d'API de ton module, relue à chaque usage : celle tapée dans l'application, sinon celle du serveur. Déclare-la dans
 * `env`, avec `inApp: true` pour qu'elle se tape dans Réglages.
 */
export { apiKey };
/** Pour un secret que ton module garde dans ses propres tables ; `openSecret` rend null s'il faut le retaper */
export { openSecret, sealSecret, secretHint } from '../server/services/secrets/index.js';
/** La clé de Claude est en place. Jamais la clé. */
export const claudeConfigured = (): boolean => Boolean(apiKey('ANTHROPIC_API_KEY'));
/** Dossier des données, pour ce qui se garde à côté de la base */
export const dataDir = (): string => config.dataDir;
export const claudeWritingModel = (): string => config.writingModel;
/** Pour une réponse à format imposé, avec le modèle choisi dans les réglages ; budget compris */
export { modelFor, structuredCall } from '../server/services/ai/index.js';
export { MAX_RULES } from '../shared/ai-instructions.js';
export { OTHER_THEME_SLUG, SEED_THEMES } from '../server/db/refusal-themes.js';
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

/* ---- Ventes et documents ------------------------------------------------------------------------------------------------ */

export { getQuote, getSale, listSales, updateSale } from '../server/db/sales.js';
/** Fait un geste sur une vente et l'écrit dans le journal, ensemble ou pas du tout */
export { auditedSale } from '../server/services/sales/audited.js';
export { sellerForQuote } from '../server/services/sales/seller.js';
export { Day, OptionalText, QuoteClientBody, today } from '../server/routes/sale-fields.js';
export { printed, sendPdf, signedPdf, signedPdfBody } from '../server/routes/pdf.js';
/** HTML → PDF A4, sans réseau ni script */
export { documentPdf } from '../server/services/sales/quote-pdf.js';
/** Texte mis en forme à la main → HTML sûr */
export { documentRichText } from '../server/services/sales/document-rich-text.js';
export { escapeHtml, receivedText } from '../server/services/outbox/message.js';
/** Un passage de document, proposé par l'IA */
export { draftDocumentText } from '../server/services/sales/document-writing.js';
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
export {
  FOLLOWED_BY_TEAM,
  type ParamGuard,
  scopedCount,
} from '../server/services/accounts/access.js';
export { modelSettingsResponse, providerAvailability } from '../server/services/ai/settings.js';
export { isLiveLead, knownLeadPlaces, knownLeads, leadsByEmail } from '../server/db/leads.js';
export { searchTargets } from '../server/services/search-targets.js';
export { type TokenUsage, webSearchUsd } from '../server/services/budget/pricing.js';
export { normalizeSourceUrl } from '../server/services/ai/seen-urls.js';
export { SearchCapSchema } from '../server/services/settings/schema.js';
export { currentSettings } from '../server/services/settings/index.js';
export { providerLabel } from '../server/services/ai/model-choice.js';
export type { SearchQueryResult } from '../server/services/ai/web-content.js';
export { searchCostByProvider } from '../server/services/budget/index.js';
export { ForbiddenError } from '../server/routes/http.js';
export { toStrictJsonSchema } from '../server/services/ai/openai-logic.js';
