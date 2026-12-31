import { simplifyText } from '../../../sdk/server.js';

import { activeFields, type Definition } from '../shared/definition.js';
import { isSearched } from '../shared/entries.js';
import type { Stored } from '../shared/values.js';

/** Le nom et les textes d'une entrée, prêts à comparer. Un numéro se cherche comme on le compose : 06 12… */
export function searchText(
  definition: Pick<Definition, 'fields'>,
  title: string,
  data: Readonly<Record<string, Stored>>,
): string {
  const parts = activeFields(definition)
    .filter((field) => isSearched(field) && data[field.id] !== undefined)
    .map((field) => {
      const text = String(data[field.id]);
      return field.type === 'phone' ? `${text} ${text.replace(/^\+\d\d/, '0')}` : text;
    });
  return [title, ...parts].map((part) => searchable(part)).join(' ');
}
/** Un nom écrit sans lettre latine reste cherchable tel quel */
export const searchable = (text: string): string => simplifyText(text) || text.trim().toLowerCase();
