/**
 * Phone numbers of a record: one number per line, the main one first (`phones[0]`, sent as the business's phone). The
 * others stay in the tool (Call, Properties). Pure functions, shared by the server and the interface, tested in
 * phones.spec.ts.
 */
import { isCountryCode, toE164, type CountryCode } from './base/index.js';

/** Between two numbers: comma, semicolon, line break, slash surrounded by spaces, “ou”, “et” */
const LIST_SEPARATOR = /\s*[,;\n]\s*|\s+\/\s+|\s+(?:ou|et|or|and)\s+/i;

/** “05 36 49 57 71, 06 39 98 25 73” → two numbers; empty ones and exact duplicates disappear */
export function splitPhones(text: string): string[] {
  return [
    ...new Set(
      text
        .split(LIST_SEPARATOR)
        .map((part) => part.replace(/^tel:/i, '').trim())
        .filter(Boolean),
    ),
  ];
}

/** List of addresses or other values separated by commas, semicolons, spaces or line breaks */
export function splitList(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((part) => part.replace(/^mailto:/i, '').trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * Readable number: a French number (“0536495771”, “+33 5 36 49 57 71”, “05.36.49.57.71”) is written “05 36 49 57 71”; a
 * number from elsewhere stays as it was typed, extra spaces removed. A national number (0 + 9 digits) is only read as
 * French if the record's country is France or unknown (“079 123 45 67” is Swiss in Switzerland).
 */
export function formatPhone(raw: string | null | undefined, country?: string | null): string {
  const value = (raw ?? '').replace(/^tel:/i, '').replace(/\s+/g, ' ').trim();
  const digits = value.replace(/[\s.()-]/g, '');
  const international = /^(?:\+|00)33(?:0)?([1-9]\d{8})$/.exec(digits)?.[1];
  const national = !country || country.toUpperCase() === 'FR';
  const pairs = (rest: string) => rest.replace(/(\d{2})(?=\d)/g, '$1 ');
  if (international) {
    // Outside France, the number keeps its country code: “+33 5 36 49 57 71”
    return national
      ? pairs(`0${international}`)
      : `+33 ${international[0]} ${pairs(international.slice(1))}`;
  }
  return national && /^0[1-9]\d{8}$/.test(digits) ? pairs(digits) : value;
}

/** Number to dial (E.164 if we can read it, France by default), otherwise the input as is */
export function dialablePhone(raw: string, country?: string | null): string {
  const code: CountryCode = isCountryCode(country) ? country : 'FR';
  return toE164(raw, code) || raw.replace(/[^\d+]/g, '');
}

/** Older record: a single item could hold several numbers (“05…, 06…”) */
export function phoneList(phones: readonly string[]): string[] {
  return [...new Set(phones.flatMap(splitPhones))];
}
