/**
 * Numéros de téléphone d'une fiche : un numéro par ligne, le principal en premier (`phones[0]`,
 * envoyé comme téléphone de l'établissement). Les autres restent dans l'outil (Appeler, Propriétés). Fonctions pures,
 * partagées par le serveur et l'interface, testées dans phones.spec.ts.
 */
import { isCountryCode, toE164, type CountryCode } from './base/index.js';

/** Entre deux numéros : virgule, point-virgule, retour à la ligne, barre oblique entourée d'espaces, « ou », « et » */
const LIST_SEPARATOR = /\s*[,;\n]\s*|\s+\/\s+|\s+(?:ou|et|or|and)\s+/i;

/** « 05 36 49 57 71, 06 39 98 25 73 » → deux numéros ; les vides et les doublons exacts disparaissent */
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

/** Liste d'adresses ou d'autres valeurs séparées par des virgules, points-virgules, espaces ou retours à la ligne */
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
 * Numéro lisible : un numéro français (« 0536495771 », « +33 5 36 49 57 71 », « 05.36.49.57.71 ») s'écrit
 * « 05 36 49 57 71 » ; un numéro d'ailleurs reste tel qu'il a été saisi, espaces en trop retirés. Un numéro national
 * (0 + 9 chiffres) n'est lu comme français que si le pays de la fiche est la France ou inconnu (« 079 123 45 67 » est
 * suisse en Suisse).
 */
export function formatPhone(raw: string | null | undefined, country?: string | null): string {
  const value = (raw ?? '').replace(/^tel:/i, '').replace(/\s+/g, ' ').trim();
  const digits = value.replace(/[\s.()-]/g, '');
  const international = /^(?:\+|00)33(?:0)?([1-9]\d{8})$/.exec(digits)?.[1];
  const national = !country || country.toUpperCase() === 'FR';
  const pairs = (rest: string) => rest.replace(/(\d{2})(?=\d)/g, '$1 ');
  if (international) {
    // Hors de France, le numéro garde son indicatif : « +33 5 36 49 57 71 »
    return national
      ? pairs(`0${international}`)
      : `+33 ${international[0]} ${pairs(international.slice(1))}`;
  }
  return national && /^0[1-9]\d{8}$/.test(digits) ? pairs(digits) : value;
}

/** Numéro à composer (E.164 si on sait le lire, France par défaut), sinon la saisie telle quelle */
export function dialablePhone(raw: string, country?: string | null): string {
  const code: CountryCode = isCountryCode(country) ? country : 'FR';
  return toE164(raw, code) || raw.replace(/[^\d+]/g, '');
}

/** Fiche d'avant : un seul élément pouvait contenir plusieurs numéros (« 05…, 06… ») */
export function phoneList(phones: readonly string[]): string[] {
  return [...new Set(phones.flatMap(splitPhones))];
}
