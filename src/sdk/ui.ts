/**
 * What a module may import from the core in `ui/`: functions and types. Components are in `sdk/components.ts`. A name
 * missing here is not promised: adding it is a choice, not an oversight.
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

/* ---- Talk to the server, to the user -------------------------------------------------------------------------------- */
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
/** The start of a file in small size, to show in an isolated page */
export { thumbOf } from '../ui/components/files/thumb';
export { useAction } from '../ui/settings/shared/action';
/** A dialog of your own: Escape, focus, click outside. `FormDialog` is almost always enough. */
export { useModal } from '../ui/components/ui/modal';
/** Amounts in settings: stored in dollars, typed in the displayed currency */
export { amountText, usdOf } from '../ui/settings/shared/amounts';
export { currencySymbol } from '../ui/money';
export { wholeNumber } from '../ui/settings/shared/numbers';
export { useLoad } from '../ui/settings/shared/load';
export { WHERE_KEYS_GO } from '../ui/settings/shared/server-keys';
export { accountOptions, isAdmin, KEPT_PREFIX, loadAccountOptions, me } from '../ui/session';
/** A value remembered on this device */
export { kept } from '../ui/kept';
export { PHONE_QUERY, TOUCH_QUERY, useMediaQuery } from '../ui/viewport';
/** `openPanel('<id>')` opens your module's right panel; `setPane` hides the navigation on a phone */
export { openPanel, setPane, usePane, useSplit } from '../ui/layout/layout';

/* ---- The open client, the clients ------------------------------------------------------------------------------------- */
/** In a client's screen: their record, and `act` to act on it */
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
/** Puts a draft in a client's email, without sending it */
export { placeDraft } from '../ui/clients/mail';
/** A message started for a client, not sent; and whether an email was opened, in words */
export { unsentMail } from '../ui/clients/mail';
export { richTextExcerpt } from '../shared/rich-text';
export { blockLead } from '../ui/clients/gestures';
export { iconByName, kindByName, type FileKind } from '../ui/components/files/preview';
export { simplifyText } from '../shared/normalize';
export { recordPhotos, viewerPhotos } from '../ui/photos';
export type { ViewerPhoto } from '../ui/photos';
export { refreshSummary } from '../ui/summary';

/* ---- The record while it is being corrected ------------------------------------------------------------------------------- */
/** The draft, what can be read in it, and its lines: rooms, rates, opening hours */
export * from '../ui/clients/record/draft';
export { focusAt, removeWithUndo } from '../ui/clients/record/lines';

/* ---- Write things the same way as everywhere else --------------------------------------------------------------------- */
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
export { holdTab, useLeaveGuard, useUnsaved } from '../ui/unsaved';
/** Images to show the AI: picked, pasted or dropped. Shown by `AiImages`, added with `AiImagesButton`. */
export { sentImages, useAiImages, type AiImagesToSend } from '../ui/ai-images';
export { inWords } from '../ui/format';
export { isShortcut } from '../ui/clients/keys';
export { infoSections } from '../ui/clients/info-sections';
export { useFirst } from '../ui/settings/shared/first';
/** Reorder a list by its handles (`Grip`), with mouse, finger or keyboard */
export { useReorder } from '../ui/settings/shared/reorder';
export { dotOf } from '../ui/settings/shared/palette';
/** The text of a chosen file; null if it is not one */
export { decodeFile } from '../ui/clients/import/read-import';
