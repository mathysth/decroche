/**
 * What a module's isolated page and the surrounding app say to each other. The app checks the sender; the isolated
 * page, which has no origin, can't talk to anyone else.
 */
import type { CorePermission } from './core.js';
import type { LocaleTexts } from './i18n.js';

/** What the isolated page runs, already compiled */
export interface AppCode {
  js: string;
  css: string;
  /** It only hears the events it is allowed to read */
  permissions: CorePermission[];
  /** Its translations, `locales/en.json` */
  texts?: LocaleTexts;
}

export interface FrameContext {
  locale: 'fr' | 'en';
  /** Requested page: `page:` followed by the end of its address, `client` or `found` */
  view: string;
  /** What follows the page in the address: /m/chantiers/detail/12 → ['12'] */
  rest: string[];
  query: Record<string, string>;
  client: { id: number; name: string } | null;
  /** The `client` view has a whole tab: it is built like a page */
  tab?: boolean;
  /** The company found by a search, before it becomes a client, and afterwards */
  found: { id: number; clientId: number | null } | null;
  /** The sale where the `sale` block is */
  sale: { id: number; clientId: number | null; clientName: string } | null;
  /** The list of a two-column page (<Split>) */
  split?: { width: number; collapsed: boolean };
  settings: Record<string, string | number | boolean>;
  /** The person can change this module: a pencil next to the title leads there */
  editable: boolean;
}

export type ToFrame =
  | { type: 'start'; code: AppCode; context: FrameContext; kept: Record<string, unknown> }
  | { type: 'move'; context: FrameContext }
  /** What it keeps in this browser (`kept`) changed in another tab */
  | { type: 'kept'; key: string; value: unknown }
  /** A block in a page: where it is drawn within its frame, as wide as the screen */
  | { type: 'place'; left: number; top: number; width: number }
  | { type: 'answer'; id: number; ok: true; value: unknown }
  | { type: 'answer'; id: number; ok: false; error: string }
  | { type: 'event'; name: string; clientId: number | null; data: unknown };

export type FromFrame =
  | { type: 'ready' }
  /** Drawn a first time without errors */
  | { type: 'shown' }
  | { type: 'height'; height: number }
  /** A list or dialog is open: it needs the whole screen */
  | { type: 'over'; on: boolean }
  | { type: 'error'; message: string; where: string | null }
  | { type: 'call'; id: number; method: string; input: unknown }
  /** ⌘K and the app's other shortcuts */
  | { type: 'key'; key: string; meta: boolean; ctrl: boolean; shift: boolean };

/** What the surrounding app does, without going through the server */
export const UI_METHODS = [
  {
    name: 'files.upload',
    about:
      'Keeps a file picked with <input type="file"> or dropped on the page: 25 MB at most, any type. To read it back, rename it or delete it: core.files.',
    input:
      "{ file: File | Blob; name?: string /* otherwise the file's own name */; clientId?: number }",
    returns:
      '{ id: number; name: string; size: number; clientId: number | null; addedBy: { id: number; name: string } | null; addedAt: string }',
  },
  {
    name: 'ui.toast',
    about:
      'A short message at the bottom of the screen. With undo, it has an “Undo” button and the response says whether it was clicked; action: the same button, with this word.',
    input: '{ text: string; tone?: "ok" | "danger"; undo?: boolean; action?: string }',
    returns: 'void | boolean',
  },
  {
    name: 'ui.confirm',
    about: 'Asks a question before something that can’t be undone; true if the person accepts.',
    input: '{ title: string; text?: string; yes?: string; danger?: boolean }',
    returns: 'boolean',
  },
  {
    name: 'ui.go',
    about:
      'Changes page. “stats” or “detail/12”: a page of the module; “./”: the first one. “?month=2026-03”: the same one, with this choice in the address (read it in usePlace().query). “/clients/12”, “/sales”: a page of Décroche. `replace`: without an extra step for “Back”.',
    input: '{ to: string; replace?: boolean }',
    returns: 'void',
  },
  {
    name: 'ui.open',
    about: 'Opens a website in a new tab, after a click. Requires the “web” permission.',
    input: '{ url: string }',
    returns: 'void',
  },
  {
    name: 'ui.reveal',
    about: 'In the `found` block: unfolds the section it sits in, once it has something to show.',
    input: '{}',
    returns: 'void',
  },
  {
    name: 'ui.pickClient',
    about: 'Has the person pick a client in a window; null if they close it.',
    input: '{ title?: string /* “Who is the contract for?” */ }',
    returns: '{ id: number; name: string; email: string | null } | null',
  },
  {
    name: 'ui.addClient',
    about:
      'Opens “Add a client”, already filled in. Once added, or if already known, their page opens. Requires “clients:write”.',
    input: '{ name?: string; email?: string }',
    returns: 'void',
  },
  {
    name: 'ui.addSale',
    about:
      'Has the person record a sale for a client in Décroche’s window; null if they close it. `yes`: the button. Requires “sales:write”.',
    input: '{ clientId: number; title?: string; yes?: string }',
    returns: '{ id: number } | null',
  },
  {
    name: 'ui.addPayment',
    about:
      'Has the person record a payment received for a sale; true if done. Requires “sales:write” and an administrator.',
    input: '{ saleId: number }',
    returns: 'boolean',
  },
  {
    name: 'ui.editSeller',
    about:
      'Has the person fill in the team’s details, to be read back with sales.seller; true if done. Requires “sales:write” and an administrator.',
    input: '{}',
    returns: 'boolean',
  },
  {
    name: 'ui.writeEmail',
    about:
      'Opens a client’s conversation with this email ready to review: the person edits it and sends it themselves. Refused if the client no longer wants to be contacted. `email.sent` says it has gone. Requires “clients:write”.',
    input: '{ clientId: number; subject: string; body: string }',
    returns: 'void',
  },
  {
    name: 'ui.mailDrafts',
    about:
      'The messages started for clients from this browser and not sent yet. Requires “mail:read”.',
    input: '{}',
    returns: '{ clientId: number; clientName: string; subject: string; text: string }[]',
  },
  {
    name: 'ui.openFile',
    about:
      'Saves to the computer a core.files file, or an attachment from mail.get: “index” is its number in files.',
    input:
      '{ id: number } | { mail: { boxId: number; folder: "inbox" | "sent"; uid: number; index: number } }',
    returns: 'void',
  },
  {
    name: 'ui.viewFile',
    about:
      'Shows a core.files file, or an attachment (mail, as in ui.openFile), full size without saving it: PDF, images, Excel, text. For other types, offers to save it.',
    input: '{ id?: number; mail?: …; name: string; size: number }',
    returns: 'void',
  },
  {
    name: 'ui.download',
    about: 'Saves a text file (CSV, JSON…) to the computer.',
    input: '{ name: string; content: string; type?: string }',
    returns: 'void',
  },
  {
    name: 'ui.copy',
    about: 'Copies a text.',
    input: '{ text: string }',
    returns: 'void',
  },
] as const;
