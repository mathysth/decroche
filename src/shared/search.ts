/**
 * Recherche d'un prospect ou d'un candidat, sur MiniSearch : mot par mot, sans tenir compte des tirets,
 * espaces, accents ni majuscules, une ou deux fautes de frappe acceptées dans un mot long, le nom avant le reste.
 */
import MiniSearch from 'minisearch';

import { splitPhones } from './phones.js';

export interface SearchDoc {
  name?: string | null;
  city?: string | null;
  /** Sites, e-mails, comptes, adresse… */
  details?: readonly (string | null | undefined)[];
  phones?: readonly (string | null | undefined)[];
}

/** « Le-Loft de l’Œuvre » → « le loft de l oeuvre » */
function simplify(text: string | null | undefined): string {
  return (
    (text ?? '')
      .toLowerCase()
      .replaceAll('œ', 'oe')
      .replaceAll('æ', 'ae')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      // « Maynière » et « Mainière » se prononcent pareil
      .replaceAll('y', 'i')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  );
}
const compact = (text: string | null | undefined) => simplify(text).replaceAll(' ', '');

/** Chiffres d'un numéro, à la française : « +33 3 53 01 » et « 03.53.01 » donnent « 035301 » */
export const phoneDigits = (phone: string) =>
  phone
    .trim()
    .replace(/^(?:\+|00)33[\s.()-]*0?/, '0')
    .replace(/\D/g, '');

/** Prépare la recherche dans une liste ; la fonction rendue donne les éléments trouvés, le plus proche d'abord */
export function createSearch<T>(
  items: readonly T[],
  toDoc: (item: T) => SearchDoc,
): (query: string) => T[] {
  const docs = items.map((item, id) => {
    const { name, city, details = [], phones = [] } = toDoc(item);
    const known = details.filter((value) => !!value);
    return {
      id,
      name: simplify(name),
      city: simplify(city),
      details: simplify(known.join(' ')),
      // « leloft » trouve « Le Loft », « le loft » trouve « leloftdesquais.example »
      compact: [name, ...known].map(compact),
      phones: phones.flatMap((phone) => splitPhones(phone ?? '')).map(phoneDigits),
    };
  });
  const index = new MiniSearch<(typeof docs)[number]>({
    fields: ['name', 'city', 'details'],
    tokenize: (text) => text.split(' ').filter(Boolean),
    processTerm: (term) => term,
    searchOptions: {
      boost: { name: 4, city: 2 },
      combineWith: 'AND',
      prefix: true,
      fuzzy: (term) => (term.length < 5 || /\d/.test(term) ? false : term.length < 7 ? 1 : 2),
    },
  });
  index.addAll(docs);

  return (query) => {
    if (/^[+\d][\d\s.()-]*$/.test(query.trim())) {
      const number = phoneDigits(query);
      const byPhone = docs.filter((doc) => doc.phones.some((phone) => phone.includes(number)));
      if (number.length >= 3 && byPhone.length) return byPhone.map((doc) => items[doc.id]!);
    }
    const joined = compact(query);
    if (!joined) return [];
    const glued =
      joined.length >= 3
        ? docs.filter((doc) => doc.compact.some((value) => value.includes(joined)))
        : [];
    // Nom qui contient la recherche telle quelle, puis les mots retrouvés, puis les adresses de site
    const inName = glued
      .filter((doc) => doc.compact[0]!.includes(joined))
      .sort((a, b) => a.compact[0]!.length - b.compact[0]!.length);
    const ids = new Set([
      ...inName.map((doc) => doc.id),
      ...index.search(simplify(query)).map((hit) => hit.id as number),
      ...glued.map((doc) => doc.id),
    ]);
    return [...ids].map((id) => items[id]!);
  };
}
