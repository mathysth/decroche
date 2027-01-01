/**
 * Interface translation. The French text is the key: `tr('Ajouter un client')`, with named placeholders:
 * `tr('{count} appels', { count })`. In French, the text is shown as is; in English, it is looked up in src/ui/locales/en.ts (`pnpm
 * i18n:check` lists the missing ones).
 *
 * Only the interface changes language (src/ui/i18n.ts, before the other modules load). On the server, everything stays
 * in French: these texts also go into the AI's instructions and into the database.
 */
import type { Locale } from './base/index.js';

type Params = Record<string, unknown>;

let locale: Locale = 'fr';
let messages: Readonly<Record<string, string>> = {};

/**
 * “Mot”, 3 % or “quoi ?” don't break at the end of a line. These non-breaking spaces are added at display time: code
 * and translations are written with plain spaces.
 */
let unbreakable = false;
const FRENCH_SPACE = /(?<=«) | (?=[»:;!?%€])|(?<=\d) (?=h\b|\d{3}\b)/g;
const typeset = (text: string): string =>
  unbreakable ? text.replace(FRENCH_SPACE, '\u00a0') : text;

/** Called by the interface only, dictionary empty in French */
export function setMessages(next: Locale, dictionary: Readonly<Record<string, string>>): void {
  locale = next;
  messages = dictionary;
  unbreakable = next === 'fr';
}

/**
 * Texts of a module written in the app, by language: `first`, in its isolated page, its own take precedence over ours
 */
export type LocaleTexts = Partial<Record<Locale, Readonly<Record<string, string>>>>;
export function addMessages(texts: LocaleTexts | undefined, first = false): void {
  const own = texts?.[locale];
  if (own) messages = first ? { ...messages, ...own } : { ...own, ...messages };
}

export const currentLocale = (): Locale => locale;

/** Singular or plural: “0 client” in French, “0 clients” in English */
export const isSingular = (value: unknown): boolean =>
  locale === 'fr' ? Math.abs(Number(value)) < 2 : Number(value) === 1;

/**
 * `{count}`: the value; `{count:prospect|prospects}`: one or the other depending on the value, with no other
 * placeholder inside
 */
function fill(message: string, params: Params): string {
  return message.replace(
    /\{(\w+)(?::([^|{}]*)\|([^{}]*))?\}/g,
    (whole, name: string, one: string | undefined, many: string | undefined) => {
      if (!(name in params)) return whole;
      const value = params[name];
      if (one !== undefined) return (isSingular(value) ? one : many) ?? '';
      return value === null || value === undefined ? '' : String(value);
    },
  );
}

export function tr(message: string, params?: Params): string {
  const text = typeset(messages[message] ?? message);
  return params ? fill(text, params) : text;
}

/* ---- Texts coming from the server (errors, log, progress) -------------------------------------------------------- */

let patterns: { regex: RegExp; names: string[]; message: string }[] = [];
const PLACEHOLDER = /\{(\w+)\}/g;
/** Always a number: without that, “Tour {round}” would also translate the start of a team note */
const NUMERIC = new Set(['id', 'leadId', 'search_id', 'round', 'count', 'failed', 'status']);

/** Server messages to recognise despite their values: “Prospect {id} introuvable” (locales/en-server.ts) */
export function setServerMessages(keys: readonly string[]): void {
  patterns = keys
    .filter((key) => /\{\w+\}/.test(key))
    // The most fixed text first: the most precise message wins
    .sort((a, b) => b.replace(PLACEHOLDER, '').length - a.replace(PLACEHOLDER, '').length)
    .map((key) => ({
      message: key,
      names: [...key.matchAll(PLACEHOLDER)].map((match) => match[1]!),
      regex: new RegExp(
        `^${key
          .split(/(\{\w+\})/)
          .map((part, i) =>
            i % 2 === 0
              ? part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
              : NUMERIC.has(part.slice(1, -1))
                ? '(\\d+)'
                : '([\\s\\S]*?)',
          )
          .join('')}$`,
      ),
    }));
}

/** French text from the server in the interface language; as is if unknown (note, AI text) */
export function trServer(text: string): string;
export function trServer(text: string | null | undefined): string | null;
export function trServer(text: string | null | undefined): string | null {
  if (!text) return text ?? null;
  // Nothing needs translating into French, except what a module wrote in another language
  if (locale === 'fr') return messages[text] ?? text;
  if (messages[text] !== undefined) return messages[text];
  for (const { regex, names, message } of patterns) {
    const match = regex.exec(text);
    if (!match) continue;
    const params = Object.fromEntries(names.map((name, i) => [name, trServer(match[i + 1] ?? '')]));
    return tr(message, params);
  }
  return text;
}

/* ---- Punctuation around free text --------------------------------------------------------------------------------- */

/** “Téléphone :” in French, “Phone:” in English */
export const withColon = (label: string): string =>
  locale === 'fr' ? typeset(`${label} :`) : `${label}:`;

/** Quotation: « … » in French, “…” in English */
export const quoted = (text: string): string =>
  locale === 'fr' ? typeset(`« ${text} »`) : `“${text}”`;
