/**
 * Traduction de l'interface. Le texte français est la clé : `tr('Ajouter un client')`, avec des repères
 * nommés : `tr('{count} appels', { count })`. En français, le texte s'affiche tel quel ; en anglais, il est cherché
 * dans src/ui/locales/en.ts (`pnpm i18n:check` liste les manquants).
 *
 * Seule l'interface change de langue (src/ui/i18n.ts, avant le chargement des autres modules). Sur le serveur, tout
 * reste en français : ces textes partent aussi dans les consignes de l'IA et dans la base.
 */
import type { Locale } from './base/index.js';

type Params = Record<string, unknown>;

let locale: Locale = 'fr';
let messages: Readonly<Record<string, string>> = {};

/**
 * « Mot », 3 % ou « quoi ? » ne se coupent pas en bout de ligne. Ces espaces insécables se posent à l'affichage : le code
 * et les traductions s'écrivent avec des espaces simples.
 */
let unbreakable = false;
const FRENCH_SPACE = /(?<=«) | (?=[»:;!?%€])|(?<=\d) (?=h\b|\d{3}\b)/g;
const typeset = (text: string): string =>
  unbreakable ? text.replace(FRENCH_SPACE, '\u00a0') : text;

/** Appelée par l'interface seulement, dictionnaire vide en français */
export function setMessages(next: Locale, dictionary: Readonly<Record<string, string>>): void {
  locale = next;
  messages = dictionary;
  unbreakable = next === 'fr';
}

/** Textes d'un module écrit dans l'application, par langue : `first`, dans sa page isolée, les siens passent avant les nôtres */
export type LocaleTexts = Partial<Record<Locale, Readonly<Record<string, string>>>>;
export function addMessages(texts: LocaleTexts | undefined, first = false): void {
  const own = texts?.[locale];
  if (own) messages = first ? { ...messages, ...own } : { ...own, ...messages };
}

export const currentLocale = (): Locale => locale;

/** Singulier ou pluriel : « 0 client » en français, « 0 clients » en anglais */
export const isSingular = (value: unknown): boolean =>
  locale === 'fr' ? Math.abs(Number(value)) < 2 : Number(value) === 1;

/** `{count}` : la valeur ; `{count:prospect|prospects}` : l'un ou l'autre selon la valeur, sans autre repère dedans */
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

/* ---- Textes venus du serveur (erreurs, journal, avancement) ------------------------------------------------------ */

let patterns: { regex: RegExp; names: string[]; message: string }[] = [];
const PLACEHOLDER = /\{(\w+)\}/g;
/** Toujours un nombre : sans ça, « Tour {round} » traduirait aussi le début d'une note de l'équipe */
const NUMERIC = new Set(['id', 'leadId', 'search_id', 'round', 'count', 'failed', 'status']);

/** Messages du serveur à reconnaître malgré leurs valeurs : « Prospect {id} introuvable » (locales/en-server.ts) */
export function setServerMessages(keys: readonly string[]): void {
  patterns = keys
    .filter((key) => /\{\w+\}/.test(key))
    // Le plus de texte fixe d'abord : le message le plus précis l'emporte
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

/** Texte français du serveur dans la langue de l'interface ; tel quel s'il est inconnu (note, texte de l'IA) */
export function trServer(text: string): string;
export function trServer(text: string | null | undefined): string | null;
export function trServer(text: string | null | undefined): string | null {
  if (!text) return text ?? null;
  // Rien n'est à traduire en français, sauf ce qu'un module a écrit dans une autre langue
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

/* ---- Ponctuation autour d'un texte libre -------------------------------------------------------------------------- */

/** « Téléphone : » en français, “Phone:” en anglais */
export const withColon = (label: string): string =>
  locale === 'fr' ? typeset(`${label} :`) : `${label}:`;

/** Citation : « … » en français, “…” en anglais */
export const quoted = (text: string): string =>
  locale === 'fr' ? typeset(`« ${text} »`) : `“${text}”`;
