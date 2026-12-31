/**
 * Ce qu'un module peut importer du noyau dans `ui/` : fonctions et types. Les composants sont dans
 * `sdk/components.ts`. Un nom absent d'ici n'est pas promis : l'ajouter est un choix, pas un oubli.
 */
export * from './shared';

export { defineUiModule } from '../ui/modules/types';
export type {
  Command,
  EventLine,
  LeadCard,
  LeadColumn,
  LeadFilter,
  LeadPage,
  MenuLink,
  ModuleJournal,
  ModuleNotice,
  NavPage,
  PhotoMark,
  AiTaskRow,
  BudgetSlotProps,
  MoreClients,
  ServerKey,
  SettingsPage,
  RecordSlotEmits,
  RecordSlotProps,
  SaleLink,
  SaleSlotEmits,
  SaleSlotProps,
  SalesPage,
  SidePanel,
  UiEmailToken,
  UiModule,
} from '../ui/modules/types';
export {
  isModuleOn,
  loadEnabledModules,
  moduleHint,
  moduleSettings,
  moduleStatus,
  service,
} from '../ui/modules/registry';

/* ---- Parler au serveur, à l'utilisateur ----------------------------------------------------------------------------- */
export { api, ApiError, errorMessage, streamEvents } from '../ui/api';
export {
  ask,
  confirmAction,
  copyContact,
  copyText,
  dismissToast,
  toast,
  toastWithUndo,
} from '../ui/feedback';
/** Le début d'un fichier en petit, à montrer dans une page isolée */
export { thumbOf } from '../ui/components/files/thumb';
export { useAction } from '../ui/settings/shared/action';
/** Une fenêtre à soi : Échap, focus, clic à côté. `FormDialog` suffit presque toujours. */
export { useModal } from '../ui/components/ui/modal';
/** Montants des réglages : gardés en dollars, tapés dans la monnaie affichée */
export { amountText, usdOf } from '../ui/settings/shared/amounts';
export { currencySymbol } from '../ui/money';
export { wholeNumber } from '../ui/settings/shared/numbers';
export { useLoad } from '../ui/settings/shared/load';
export { WHERE_KEYS_GO } from '../ui/settings/shared/server-keys';
export { accountOptions, isAdmin, KEPT_PREFIX, loadAccountOptions, me } from '../ui/session';
/** Une valeur retenue sur cet appareil */
export { kept } from '../ui/kept';
export { PHONE_QUERY, TOUCH_QUERY, useMediaQuery } from '../ui/viewport';
/** `openPanel('<id>')` ouvre le panneau de droite de ton module ; `setPane` cache la navigation d'un téléphone */
export { openPanel, setPane, usePane, useSplit } from '../ui/layout/layout';

/* ---- Le client ouvert, les clients ------------------------------------------------------------------------------------ */
/** Dans un écran d'un client : sa fiche, et `act` pour agir dessus */
export { useLead } from '../ui/components/panel/context';
export type { LeadContext } from '../ui/components/panel/context';
export {
  details,
  leadName,
  leads,
  leadsLoaded,
  loadLeads,
  setLeadStatus,
  upsertLead,
} from '../ui/leads';
export { statusLabel } from '../ui/statuses';
export { views } from '../ui/lead-views';
export { products } from '../ui/products';
export { createTag, loadTags, tags } from '../ui/tags';
/** Pose un brouillon dans l'e-mail d'un client, sans l'envoyer */
export { placeDraft } from '../ui/clients/mail';
/** Un message commencé pour un client, pas envoyé ; et si un e-mail a été ouvert, en mots */
export { unsentMail } from '../ui/clients/mail';
export { richTextExcerpt } from '../shared/rich-text';
export { blockLead } from '../ui/clients/gestures';
export { iconByName, kindByName, type FileKind } from '../ui/components/files/preview';
export { simplifyText } from '../shared/normalize';
export { recordPhotos, viewerPhotos } from '../ui/photos';
export type { ViewerPhoto } from '../ui/photos';
export { refreshSummary } from '../ui/summary';

/* ---- La fiche pendant qu'on la corrige ------------------------------------------------------------------------------------ */
/** Le brouillon, ce qu'on y lit, et ses lignes : salles, tarifs, horaires */
export * from '../ui/clients/record/draft';
export { focusAt, removeWithUndo } from '../ui/clients/record/lines';

/* ---- Écrire les choses comme partout ailleurs ------------------------------------------------------------------------- */
export {
  capitalize,
  displayPhone,
  formatBytes,
  formatDate,
  formatDay,
  formatMoney,
  formatShortCents,
  plural,
  weekdayName,
} from '../ui/format';
export { now } from '../ui/clients/inbox';
export { ago, dayDiff, dayInText, hourOf, momentInText } from '../ui/clients/words';
export { eurosInput, localDay } from '../ui/sales';
export { revealInScrollArea } from '../ui/scroll';
export { formatPrice } from '../ui/format';
export { fold } from '../ui/components/ui/popover';
export { hostOf } from '../ui/leads';
export { providerName } from '../ui/providers';
export { whereNext } from '../ui/clients/import/next';
export { uid, usePopover } from '../ui/components/ui/popover';
export { initialOf } from '../ui/format';
export { pageLabel } from '../ui/leads';
export { setPageTitle } from '../ui/router';
export { moneyDisplay } from '../ui/money';
export { blockedBy } from '../ui/clients/import/reasons';
export { useUnsaved } from '../ui/unsaved';
export { inWords } from '../ui/format';
export { isShortcut } from '../ui/clients/keys';
export { infoSections } from '../ui/clients/info-sections';
export { useFirst } from '../ui/settings/shared/first';
/** Ranger une liste par ses poignées (`Grip`), à la souris, au doigt ou au clavier */
export { useReorder } from '../ui/settings/shared/reorder';
export { dotOf } from '../ui/settings/shared/palette';
/** Le texte d'un fichier choisi ; null si ce n'en est pas un */
export { decodeFile } from '../ui/clients/import/read-import';
