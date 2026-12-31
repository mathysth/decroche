/**
 * La valeur d'un champ : ce qu'on accepte, ce qu'on garde, et comment elle se lit. Le serveur vérifie ici chaque valeur
 * avant de l'écrire, d'où qu'elle vienne. Fonctions pures, testées dans values.spec.ts.
 */
import {
  normalizeEmail,
  normalizePhone,
  parseAmount,
  parseEuros,
  safeUrl,
  simplifyText,
} from '../../../sdk/shared.js';

import { isKept, LIMITS, type Choice, type CustomField, type FieldType } from './definition.js';

/** Un montant est en centimes, une date est « AAAA-MM-JJ », un choix est son identifiant */
export type Stored = string | number | boolean;
export type Checked = { ok: true; value: Stored | null } | { ok: false; reason: string };

/** Dit après le nom du champ : « Montant » : écris un montant, par exemple 1250,50. */
export const WRONG: Record<FieldType, string> = {
  text: 'c’est trop long.',
  long_text: 'c’est trop long.',
  number: 'écris un nombre.',
  amount: 'écris un montant, par exemple 1250,50.',
  date: 'écris une date, par exemple 2027-03-15.',
  boolean: 'réponds par oui ou par non.',
  choice: 'ce choix n’existe pas.',
  link: 'écris une adresse qui commence par https://.',
  email: 'ce n’est pas une adresse e-mail.',
  phone: 'ce n’est pas un numéro de téléphone.',
  client: 'ce client est introuvable.',
  person: 'cette personne est introuvable.',
};
const wrong = (type: FieldType): Checked => ({ ok: false, reason: WRONG[type] });
const ok = (value: Stored | null): Checked => ({ ok: true, value });

const NUMBER_MAX = 1e12;
export const AMOUNT_MAX = 999_999_999;

function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
/** « exemple.fr » s'écrit souvent sans https:// ; « javascript:… » n'en devient jamais un lien */
function asLink(text: string): string | null {
  if (text.length > LIMITS.link || /\s/.test(text)) return null;
  const bare = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#]|$)/i.test(text);
  return safeUrl(bare ? `https://${text}` : text);
}

/** Une valeur reçue par l'API. Vide : `null`. Un client et une personne se vérifient dans la base, pas ici. */
export function checkValue(field: Pick<CustomField, 'type' | 'choices'>, raw: unknown): Checked {
  const { type } = field;
  if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim()))
    return ok(null);
  if (type === 'boolean') return typeof raw === 'boolean' ? ok(raw) : wrong(type);
  if (type === 'number')
    return typeof raw === 'number' && Math.abs(raw) <= NUMBER_MAX ? ok(raw) : wrong(type);
  if (type === 'amount')
    return Number.isInteger(raw) && Number(raw) >= 0 && Number(raw) <= AMOUNT_MAX
      ? ok(Number(raw))
      : wrong(type);
  if (type === 'client' || type === 'person')
    return Number.isSafeInteger(raw) && Number(raw) > 0 ? ok(Number(raw)) : wrong(type);
  if (typeof raw !== 'string') return wrong(type);
  const text = raw.trim();
  if (type === 'text') {
    const line = text.replace(/\s+/g, ' ');
    return line.length <= LIMITS.text ? ok(line) : wrong(type);
  }
  if (type === 'long_text')
    return text.length <= LIMITS.longText ? ok(text.replace(/\r\n?/g, '\n')) : wrong(type);
  if (type === 'date') return isDay(text) ? ok(text) : wrong(type);
  if (type === 'choice')
    return field.choices?.some(({ id }) => id === text) ? ok(text) : wrong(type);
  const value =
    type === 'link'
      ? asLink(text)
      : text.length > LIMITS.text
        ? null
        : type === 'email'
          ? normalizeEmail(text)
          : normalizePhone(text);
  return value ? ok(value) : wrong(type);
}

const YES = new Set(['oui', 'yes', 'vrai', 'true', '1', 'x']);
const NO = new Set(['non', 'no', 'faux', 'false', '0']);

/** Une valeur écrite en toutes lettres, dans un CSV ou dans un champ qui change de type */
export function readText(field: Pick<CustomField, 'type' | 'choices'>, written: string): Checked {
  const { type } = field;
  const text = written.trim();
  if (!text) return ok(null);
  if (type === 'number') {
    const value = parseAmount(text);
    return value === null ? wrong(type) : checkValue(field, value);
  }
  if (type === 'amount') {
    const value = parseEuros(text);
    return value === null ? wrong(type) : checkValue(field, value);
  }
  if (type === 'date') {
    // « 03/04/2027 » : le jour, puis le mois
    const [, day, month, year] = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(text) ?? [];
    return checkValue(
      field,
      year ? `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}` : text,
    );
  }
  if (type === 'boolean') {
    const word = simplifyText(text);
    return YES.has(word) ? ok(true) : NO.has(word) ? ok(false) : wrong(type);
  }
  if (type === 'choice') {
    const found = choiceNamed(field.choices, text);
    return found ? ok(found.id) : wrong(type);
  }
  return checkValue(field, text);
}

/** Sans accents ni majuscules ; un nom sans lettre latine se compare tel quel */
const nameKey = (label: string): string => simplifyText(label) || label.trim().toLowerCase();
export const sameName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);
/** Parmi ceux qu'on propose d'abord : un choix retiré ne passe pas devant celui qui l'a remplacé */
export const choiceNamed = (
  choices: readonly Choice[] | undefined,
  label: string,
): Choice | undefined => {
  const same = choices?.filter((choice) => sameName(choice.label, label)) ?? [];
  return same.find(isKept) ?? same[0];
};

export type Words = { yes: string; no: string; comma: boolean };
export const FRENCH: Words = { yes: 'oui', no: 'non', comma: true };
export const ENGLISH: Words = { yes: 'yes', no: 'no', comma: false };

/** En toutes lettres, pour un export ou un champ qui devient du texte. `readText` sait le relire. */
export function textOf(
  field: Pick<CustomField, 'type' | 'choices'>,
  value: Stored,
  words: Words = FRENCH,
): string {
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  if (typeof value === 'number') {
    const text = field.type === 'amount' ? (value / 100).toFixed(2) : String(value);
    return words.comma ? text.replace('.', ',') : text;
  }
  if (field.type === 'choice') return field.choices?.find(({ id }) => id === value)?.label ?? '';
  return value;
}

/** La même valeur dans un autre type ; `ok: false` si elle n'y rentre pas */
export function convertValue(
  from: Pick<CustomField, 'type' | 'choices'>,
  to: Pick<CustomField, 'type' | 'choices'>,
  value: Stored,
  words: Words = FRENCH,
): Checked {
  // Un texte sur plusieurs lignes en perdrait en tenant sur une seule
  if (from.type === 'long_text' && to.type === 'text' && /\n/.test(String(value)))
    return wrong('text');
  // « 01000 » est un code, pas mille
  if (from.type === 'text' && to.type === 'number' && /^-?0\d/.test(String(value)))
    return wrong('number');
  return readText(to, textOf(from, value, words));
}
