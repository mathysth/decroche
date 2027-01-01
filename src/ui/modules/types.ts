/**
 * What a module can add to the interface. Everything is optional except `id`. Nothing is read while the module is off,
 * and the core knows no module by name. Server side: src/server/modules/types.ts.
 */
import type { Component } from 'vue';
import type { RouteRecordRaw } from 'vue-router';

import type { AuditEntry } from '../../shared/audit';
import type { Sale } from '../../shared/sales';
import type { SpaceCategory } from '../../shared/spaces';
import type { AiTask, AppSettings, LeadDetail, LeadEvent, LeadSummary } from '../../shared/types';
import type { IconName } from '../components/Icon.vue';
import type { SectionEntry } from '../layout/layout';

export interface MenuLink {
  label: string;
  to: string;
}

/**
 * A page in the menu. It is in `routes`, at the same address. Its starting workspace is the manifest's `category`;
 * without one, the page is in “All”.
 */
export interface NavPage {
  /** /weather: it is also its key for filing it */
  to: string;
  label: string;
  icon: IconName;
  /** The workspace it goes to, if not its module's */
  category?: SpaceCategory;
  /**
   * Starting position in its workspace: after this page (clients, find, sales…), the first one that exists; otherwise
   * at the end
   */
  after?: string | readonly string[];
  /** Other words that lead to it in the ⌘K search */
  words?: string;
  /** A job is running there: what a screen reader is told about it, next to the spinner. Null: nothing */
  busy?: () => string | null;
  /** False: the entry makes no sense for this person. The page itself is protected on the server side. */
  shown?: () => boolean;
}

/** Where new clients come from: the button on empty lists, and a ⌘K line. Otherwise, a file import. */
export interface MoreClients {
  to: string;
  icon: IconName;
  /** “Find more clients” */
  label: string;
  /** While there is nobody yet: “Find my first clients” */
  firstLabel: string;
  /** In ⌘K: “Search for new clients” */
  command: string;
  words?: string;
}

/** A key stored on the server, in Settings → Models and budget. Never its value. */
export interface ServerKey {
  env: string;
  /** Who you request it from */
  name: string;
  use: string;
  /** Where to create it */
  url?: string;
}

/** An AI job whose model can be chosen */
export interface AiTaskRow {
  task: AiTask;
  label: string;
  hint: string;
}

/** A panel to the right of the current page, with its button and shortcut. The component emits `close`. */
export interface SidePanel {
  /** On the button: “Ask the assistant” */
  label: string;
  icon: IconName;
  /** A letter, with ⌘ or Ctrl. K is taken. */
  shortcut: string;
  component: Component;
  /** Page that already shows the same thing full size */
  page?: string;
}

/** A line in the ⌘K search */
export interface Command {
  key: string;
  label: string;
  icon: IconName;
  to?: string;
  run?: () => void;
}

/** A block on a client's “Business” page. The component reads its record with `useLead()`. */
export interface LeadCard {
  key: string;
  label: string;
  component: Component;
  /** Starting position: after this block (contact, follow-up, photos, company, website) */
  after?: string;
  /** Short: drawn at the bottom of the previous card rather than in its own */
  joins?: boolean;
}

/** One more page on each client: a tab and an entry in the “More actions” menu */
export interface LeadPage {
  /** /clients/12/<path> */
  path: string;
  label: string;
  /** In the menu, if the tab is too short to be understood on its own */
  menuLabel?: string;
  /** Starting position: after this tab (info, record, sales, discussion, notes); otherwise after record */
  after?: string;
  icon: IconName;
  component: Component;
}

/** A page about money, at the address `to` (/sales/…). Without `category`, it goes to the Sales workspace. */
export interface SalesPage extends SectionEntry {
  component: Component;
  /** Before its name in the menu */
  icon?: IconName;
  /** The workspace it goes to, if not its module's */
  category?: SpaceCategory;
  /** Starting position: after this page (deals, contracts…), the first one that exists; otherwise at the end */
  after?: string | readonly string[];
  /** Pages opened from it: `path` starts from its address. A `:id(\\d+)` arrives as a number. */
  children?: readonly {
    path: string;
    component: Component;
    title: string;
    /** Always the same ones, in place of those from the address */
    props?: Record<string, unknown>;
  }[];
}

/** One more page in Settings, at the address `to` (/settings/…), in the group of the one it follows (`after`) */
export type SettingsPage = Omit<SalesPage, 'icon' | 'category'>;

/** What stops work from happening, at the top of the app, for an administrator */
export interface ModuleNotice {
  text: string;
  link: string;
  to: string;
  danger?: boolean;
}

/** A grey line in a client's timeline */
export interface EventLine {
  title: string;
  icon?: IconName;
  text?: string | null;
  danger?: boolean;
}

/** One more column in the table, and the sort order that goes with it */
export interface LeadColumn {
  key: string;
  label: string;
  /** In pixels */
  width: number;
  /** Shown as long as nothing has been chosen */
  usual?: boolean;
  text: (lead: LeadSummary) => string;
  sort?: {
    /** Null: always at the end */
    value: (lead: LeadSummary) => string | number | null;
    label: string;
    reversed: string;
    /** Largest first */
    largestFirst?: boolean;
  };
}

/**
 * A filter for the client list: in the menu, in a sentence (“at Privateaser”), in a saved list. When off, the module
 * leaves these lists intact: its filter has no effect until it returns.
 */
export interface LeadFilter {
  /** Kept in saved lists, with the module name */
  key: string;
  /** Which module it belongs to, when a module carries others; otherwise the one declaring it */
  owner?: string;
  label: string;
  options: () => readonly { value: number | string; label: string; dot?: string }[];
  /** What this client has, among the values of `options` */
  values: (lead: LeadSummary) => readonly (number | string)[];
  /** Understood in typed search: “At Privateaser”; otherwise the name alone */
  say?: (name: string) => string;
  /** In an address: `/clients?competitor=7` */
  param?: string;
  /** Before the first list: what is needed for `options` */
  load?: () => Promise<void>;
}

/**
 * A link that you or the AI put in an e-mail; the real address is filled in on sending (see EmailToken on the server
 * side)
 */
export interface UiEmailToken {
  /** Placeholder written in the saved text: `{{lien_de_la_page}}` */
  token: string;
  /** What you read instead while writing: “[link to their page]” */
  words: string;
  /** In the preview, while the real link does not exist yet */
  pending: string;
  menu: { label: string; icon: IconName };
  canAdd: (lead: LeadDetail) => boolean;
  /** Why the e-mail cannot go out with this link */
  problem?: (lead: LeadDetail) => { text: string; link?: MenuLink } | null;
  /** Warns when this link is removed from a text that had it */
  lost?: (lead: LeadDetail) => string | null;
  /** Before sending: recreate a link that is missing or has expired */
  prepare?: (lead: LeadDetail) => Promise<LeadDetail | void>;
  value: (lead: LeadDetail) => string | null;
}

/** One more action in a sale's menu: it opens a page */
export interface SaleLink {
  key: string;
  label: string;
  icon: IconName;
  adminOnly?: boolean;
  /** Opened with `?from=client` or `?from=deals`, to know where to go back */
  to: string;
}

/** What the log says about a module. Read even when off: the past stays readable. */
export interface ModuleJournal {
  /** Name of each action: “Contract approved” */
  actions?: Readonly<Record<string, string>>;
  /** Name of each value (`sale.audited` on the server side), and how to read it */
  fields?: Readonly<
    Record<
      string,
      {
        label: string;
        /** Reads like this field of a sale: lines, depositPercent, status… */
        like?: string;
        text?: (value: unknown) => string;
      }
    >
  >;
  /** One more sentence, based on what is noted alongside (`marks`) */
  note?: (entry: AuditEntry) => string | null;
}

/** On a photo: a pill, or a sentence in the viewer */
export interface PhotoMark {
  tag?: { text: string; tone: 'ok' | 'warn' | 'danger' | 'muted' };
  note?: string;
}

/**
 * Places in the interface where a module puts a component. On a client, the component reads its record with
 * `useLead()`.
 * - `lead-nav`: at the end of a client's tabs
 * - `record-top`: at the top of their record, `RecordSlotProps` and `RecordSlotEmits`
 * - `budget-cells`, `budget-more`: in Settings → Models and budget, one more limit: `BudgetSlotProps`
 * - `sale-card`: on a sale, in the client's record: `SaleSlotProps` and `SaleSlotEmits`
 * - `modules-actions`: buttons at the top of Settings → Modules
 * - `modules-top`: above the module list, same page
 */
export type UiSlot =
  | 'lead-nav'
  | 'record-top'
  | 'budget-cells'
  | 'budget-more'
  | 'sale-card'
  | 'modules-actions'
  | 'modules-top'
  | 'module-actions'
  /** Placed by a module in one of its pages: “<module>.<name>”, described in its `shared/` folder */
  | `${string}.${string}`;

/** Help sentences the core shows next to a field, if a module has something to say about it */
export type HintKey = 'phones' | 'emails' | 'room-prices' | 'hours' | 'amenities';

export interface UiModule {
  /** The same as in the manifest and the folder */
  id: string;
  leadPages?: readonly LeadPage[];
  leadCards?: readonly LeadCard[];
  navPages?: readonly NavPage[];
  panel?: SidePanel;
  /** In ⌘K, below clients and pages. `typed`: what is written, never empty */
  commands?: (typed: string) => { title: string; entries: Command[] };
  salesPages?: readonly SalesPage[];
  settingsPages?: readonly SettingsPage[];
  saleLinks?: (sale: Sale) => readonly SaleLink[];
  journal?: ModuleJournal;
  /** Standalone pages, at their own address. Module off: they redirect to the home page. */
  routes?: readonly RouteRecordRaw[];
  /** Shortcuts next to the client list filters */
  listLinks?: readonly (MenuLink & { icon: IconName })[];
  slots?: Partial<Record<UiSlot, Component>>;
  /** Functions lent to other modules: `service('<module>.<name>')` */
  services?: Partial<DecrocheUiServices>;
  /** Shown in Settings → Modules, under the module: how to connect it, its settings */
  settings?: Component;
  notices?: () => ModuleNotice[];
  /** At startup, every ten seconds and on returning to the page: reread whatever progresses on its own, if needed */
  refresh?: () => void;
  moreClients?: MoreClients;
  keys?: () => readonly ServerKey[];
  aiTasks?: readonly AiTaskRow[];
  /** It scores clients (`lead.score` on the server side): the “Score” column and its sort are shown */
  scores?: boolean;
  /** Where this client comes from, at the bottom of their business page, and their Google Maps page if known */
  origin?: (lead: LeadDetail) => { link: MenuLink; mapsUrl: string | null } | null;
  hints?: Partial<Record<HintKey, string>>;
  columns?: readonly LeadColumn[];
  filters?: readonly LeadFilter[];
  photoMark?: (lead: LeadDetail, url: string) => PhotoMark | null;
  emailTokens?: readonly UiEmailToken[];
  /** Image added to the first automatic e-mail, for the preview */
  emailImage?: (lead: LeadDetail) => Promise<{ url: string; alt: string } | null>;
  thread?: {
    /** Line for a log event; undefined: it does not belong to this module */
    say: (event: LeadEvent) => EventLine | null | undefined;
    /** Already said by another line. `near`: two moments less than five minutes apart; `sentAt`: e-mails sent */
    isEcho?: (
      event: LeadEvent,
      context: { lead: LeadDetail; sentAt: string[]; near: (a: string, b: string) => boolean },
    ) => boolean;
  };
  /** Next to their first number */
  mainPhoneHint?: (lead: LeadDetail) => string | null;
  /** First sentence on the phone when they already know your offer. `who`: “Camille” preceded by a space, or empty */
  opening?: (lead: LeadDetail, who: string) => string | null;
  /** They are a client: what is said instead of “This is a client.” */
  wonText?: (lead: LeadDetail) => string | null;
  /** A job is running for them: their record reloads on its own until it ends */
  isWorking?: (lead: LeadDetail) => boolean;
  /** They just refused. Returns the record if it changed. */
  onRefused?: (lead: LeadDetail, reason: string) => Promise<LeadDetail | null>;
  /** One more sentence before deleting them */
  deleteWarning?: (lead: LeadDetail) => string | null;
}

export interface RecordSlotProps {
  record: NonNullable<LeadDetail['record']>;
  /** Changes are waiting to be saved */
  dirty: boolean;
}
export interface RecordSlotEmits {
  /** Show a field of the record */
  show: [field: string];
  /** Save, then go to this address */
  leave: [to: string];
}

export interface SaleSlotProps {
  sale: Sale;
  /** An action is in progress on this sale */
  busy: boolean;
}
export interface SaleSlotEmits {
  /** To review */
  changed: [];
}

export interface BudgetSlotProps {
  values: AppSettings;
  save: (fields: Partial<AppSettings>) => Promise<void>;
}

/** Keeps the types without changing anything: `export default defineUiModule({ … })` */
export const defineUiModule = (module: UiModule): UiModule => module;
