/** Whose number or address this is: the name is found however the number is written. */
import type { LeadSummary } from './types.js';

/** “06 12 34 56 78” and “+33612345678” are the same number: its last nine digits */
export function contactKey(contact: string): string {
  const text = contact.trim().toLowerCase();
  return text.includes('@') ? text : text.replace(/\D/g, '').slice(-9);
}

/** “Anne”, or nothing until it has been noted */
export const contactNameOf = (
  { contactNames }: Pick<LeadSummary, 'contactNames'>,
  contact: string | null | undefined,
): string | undefined => (contact ? contactNames[contactKey(contact)] : undefined);
