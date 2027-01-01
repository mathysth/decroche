/** How many of those contacted have paid. A free status does not say whether they were contacted: it does not count. */
import type { LeadSummary } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { formatPercent, plural } from '../../format';

export function conversion(leads: readonly Pick<LeadSummary, 'role'>[]) {
  const contacted = leads.filter(({ role }) => role !== 'a_appeler' && role !== 'libre').length;
  const converted = leads.filter(({ role }) => role === 'converti').length;
  return { contacted, converted, percent: contacted ? (converted / contacted) * 100 : 0 };
}

export function conversionLine(leads: readonly Pick<LeadSummary, 'role'>[]): string | null {
  const { contacted, converted, percent } = conversion(leads);
  if (!contacted) return null;
  return tr('{converted} sur {contacted}, soit {percent}.', {
    converted: plural(converted, 'client converti', 'clients convertis'),
    contacted: plural(contacted, 'contacté'),
    percent: formatPercent(percent),
  });
}
