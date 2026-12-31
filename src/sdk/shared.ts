/** Ce qu'un module peut importer du noyau dans `shared/` et `ui/` : types, textes, petites fonctions pures */
export * from '../shared/modules.js';
/** Le core : ce que l'application sait faire, sous un nom, avec le droit que chaque méthode demande */
export * from '../shared/core.js';
export * from '../shared/files.js';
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
/** Français ou anglais, d'après les mots d'un texte */
export { languageOf, type EmailOpens } from '../shared/email-tracking.js';
export type { OutboxResponse, OutgoingEmailView } from '../shared/outbox.js';
export type { EmailContext } from '../shared/outbox.js';
export * from '../shared/module-settings.js';
export { CALL_OUTCOMES, CALL_OUTCOME_LABELS } from '../shared/types.js';
export { parseRichText, type RichBlock, type RichSpan } from '../shared/rich-text.js';
/** Ventes : comment un prix se répète, où en est une vente, ce qu'on compte vendre */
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
/** Étape d'un client et prochaine chose à faire */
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
/** Espaces du menu où une page peut aller */
export { SPACE_CATEGORIES, type SpaceCategory } from '../shared/spaces.js';
/** Lire et écrire un CSV ; `toCsv` désamorce ce qu'un tableur prendrait pour une formule */
export { parseCsv, toCsv } from '../shared/csv.js';
/** Les douze couleurs des statuts et des étiquettes */
export { STATUS_PALETTE } from '../shared/statuses.js';
/** Minuscules, sans accent ni ponctuation : pour comparer des noms */
export { simplifyText } from '../shared/normalize.js';
/** Le kit des modules écrits dans l'application, et ce que se disent leur page isolée et la page autour */
export type { MailLine } from '../shared/mail.js';
export * from '../shared/kit.js';
export * from '../shared/module-frame.js';
