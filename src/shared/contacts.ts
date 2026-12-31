/** À qui est ce numéro, cette adresse : le nom se retrouve quelle que soit la façon dont le numéro est écrit. */
import type { LeadSummary } from './types.js';

/** « 06 12 34 56 78 » et « +33612345678 » sont le même numéro : ses neuf derniers chiffres */
export function contactKey(contact: string): string {
  const text = contact.trim().toLowerCase();
  return text.includes('@') ? text : text.replace(/\D/g, '').slice(-9);
}

/** « Anne », ou rien tant qu'on ne l'a pas noté */
export const contactNameOf = (
  { contactNames }: Pick<LeadSummary, 'contactNames'>,
  contact: string | null | undefined,
): string | undefined => (contact ? contactNames[contactKey(contact)] : undefined);
