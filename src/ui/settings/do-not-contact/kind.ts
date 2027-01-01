/** What was just pasted: an address, a number, a website or a SIRET, and how to find it in the list */
import type { DncEntry, DncKind } from '../../../shared/types';
import { fold } from '../../components/ui/popover';
import { displayPhone } from '../../format';

/** Null as long as it does not look like anything that can be blocked: it is then a simple search */
export function guessKind(text: string): DncKind | null {
  const value = text.trim();
  const digits = value.replace(/[\s.()-]/g, '');
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'email';
  if (/^(\d{9}|\d{14})$/.test(digits)) return 'siret';
  if (/^\+?\d{6,15}$/.test(digits)) return 'phone';
  if (/^(https?:\/\/|@)?[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(\/\S*)?$/iu.test(value)) return 'domain';
  return null;
}

export const readable = ({ kind, value }: Pick<DncEntry, 'kind' | 'value'>): string =>
  kind === 'phone' ? displayPhone(value) : value;

/** “0612” finds “+33612345678”: digits are compared without spaces or leading zero */
export function matches(entry: DncEntry, text: string): boolean {
  const query = fold(text.trim());
  if (fold(`${readable(entry)} ${entry.value} ${entry.reason ?? ''}`).includes(query)) return true;
  const digits = query.replace(/[\s.()+-]/g, '').replace(/^0+/, '');
  return /^\d{3,}$/.test(digits) && entry.value.replace(/\D/g, '').includes(digits);
}
