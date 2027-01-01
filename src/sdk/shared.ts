/** What a module may import from the core in `shared/` and `ui/`: types, texts, small pure functions */
export * from '../shared/modules.js';
/** The core: what the application can do, under a name, with the permission each method requires */
export * from '../shared/core.js';
export * from '../shared/files.js';
export * from '../shared/ai-images.js';
export type { EventData, ModuleEvent, ModuleEventName } from '../shared/module-links.js';
export { CORE_EVENTS, ownerOf } from '../shared/module-links.js';
export * from '../shared/amenities.js';
export * from '../shared/trade.js';
export * from '../shared/base/index.js';
export { AppError } from '../shared/errors.js';
export {
  addMessages,
  currentLocale,
  quoted,
  tr,
  trServer,
  withColon,
  type LocaleTexts,
} from '../shared/i18n.js';
export { safeInstagram, safeUrl, instagramHref } from '../shared/safe-url.js';
export * from '../shared/phones.js';
export * from '../shared/money.js';
export type * from '../shared/types.js';
export { EMAIL_VARIANTS, TEXT_KIND_LABELS } from '../shared/types.js';
/** French or English, based on the words of a text */
export { languageOf, type EmailOpens } from '../shared/email-tracking.js';
export type { OutboxResponse, OutgoingEmailView } from '../shared/outbox.js';
export type { EmailContext } from '../shared/outbox.js';
export * from '../shared/module-settings.js';
export { CALL_OUTCOMES, CALL_OUTCOME_LABELS } from '../shared/types.js';
export { parseRichText, type RichBlock, type RichSpan } from '../shared/rich-text.js';
/** Sales: how a price recurs, where a sale stands, what we expect to sell */
export {
  BILLING_LABELS,
  BILLINGS,
  parseEuros,
  SALE_STATUS_LABELS,
  SALE_STATUSES,
  salesPlanText,
  salesPlanValuesText,
  type QuoteSeller,
  type Sale,
  type SalePayment,
  type SaleSchedule,
} from '../shared/sales.js';
/** A client's stage and the next thing to do */
export { isFirstCall, stageOf, todosOf } from '../shared/stages.js';
export { EMPTY_FILTERS, type LeadView } from '../shared/views.js';
export { USER_ROLE_LABELS, type CurrentUser } from '../shared/accounts.js';
export { clockTime, dayKey, STATS_TIME_ZONE } from '../shared/zoned.js';
export type { CompanyCandidate, CompanyInfo } from '../shared/company.js';
export { hostOf, normalizeUrl } from '../shared/normalize.js';
export { STATUS_NOTE_MAX } from '../shared/status-notes.js';
export { createSearch } from '../shared/search.js';
export { readStatusNote } from '../shared/status-notes.js';
export { isSingular } from '../shared/i18n.js';
export {
  dropTrunkZero,
  isLuhnValid,
  normalizeEmail,
  normalizePhone,
  normalizeSiret,
  siteKey,
} from '../shared/normalize.js';
export { JOURNEYS, type Journey } from '../shared/outbox.js';
export type { SalesPlan } from '../shared/sales.js';
/** Menu spaces a page can go into */
export { SPACE_CATEGORIES, type SpaceCategory } from '../shared/spaces.js';
/** Read and write a CSV; `toCsv` defuses anything a spreadsheet would take for a formula */
export { parseCsv, toCsv } from '../shared/csv.js';
/** The twelve colors of statuses and labels */
export { STATUS_PALETTE } from '../shared/statuses.js';
/** Lowercase, without accents or punctuation: for comparing names */
export { simplifyText } from '../shared/normalize.js';
/**
 * The kit for modules written in the application, and what their isolated page and the surrounding page say to each
 * other
 */
export type { MailLine } from '../shared/mail.js';
export * from '../shared/kit.js';
export * from '../shared/module-frame.js';
