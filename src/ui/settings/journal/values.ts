/** A log value, as it is read: never a field name or JSON. Pure, tested in values.spec.ts. */
import type { AuditChange } from '../../../shared/audit';
import { tr, withColon } from '../../../shared/i18n';
import {
  BILLING_LABELS,
  SALE_STATUS_LABELS,
  type PlannedPayment,
  type SaleLine,
  type SalePayment,
  type SaleStatus,
} from '../../../shared/sales';
import { moduleAuditField } from '../../modules/registry';
import { formatDate, formatShortCents } from '../../format';

const FIELDS: Record<string, string> = {
  status: tr('Progress'),
  soldOn: tr('Sale date'),
  depositPercent: tr('Deposit'),
  lines: tr('What is sold'),
  notes: tr('Notes'),
  payments: tr('Payments'),
  quotes: tr('Quotes'),
  plan: tr('Payment schedule'),
};
export const fieldLabel = (field: string): string =>
  FIELDS[field] ?? moduleAuditField(field)?.label ?? field;

const line = ({ label, amountCents, billing, description }: SaleLine): string =>
  [
    `${withColon(label)} ${formatShortCents(amountCents)}, ${BILLING_LABELS[billing].toLowerCase()}`,
    description,
  ]
    .filter(Boolean)
    .join('\n');
const payment = ({ amountCents, paidOn, note }: Omit<SalePayment, 'id'>): string =>
  [`${formatShortCents(amountCents)}, ${formatDate(paidOn)}`, note].filter(Boolean).join('\n');
const planned = ({ amountCents, dueOn, label }: PlannedPayment): string =>
  [`${formatShortCents(amountCents)}, ${formatDate(dueOn)}`, label].filter(Boolean).join(', ');
const quote = ({ number, signedAt }: { number: string; signedAt: string | null }): string =>
  signedAt ? tr('{number}, signed on {date}', { number, date: formatDate(signedAt) }) : number;

/** An address, a list: one line per value */
const partsOf = (value: object): string =>
  Object.values(value)
    .filter((part) => part !== null && part !== '')
    .map((part) => (typeof part === 'object' ? partsOf(part as object) : String(part)))
    .join('\n');

/** Empty: there was nothing */
export function valueText({ field }: Pick<AuditChange, 'field'>, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const own = moduleAuditField(field);
  if (own?.text) return own.text(value);
  if (own?.like) return valueText({ field: own.like }, value);
  if (/(On|At)$/.test(field)) return formatDate(String(value));
  switch (field) {
    case 'status':
      return SALE_STATUS_LABELS[value as SaleStatus] ?? String(value);
    case 'depositPercent':
      return `${String(value)} %`;
    case 'lines':
      return (value as SaleLine[]).map(line).join('\n');
    case 'payments':
      return (value as SalePayment[]).map(payment).join('\n');
    case 'quotes':
      return (value as { number: string; signedAt: string | null }[]).map(quote).join('\n');
    case 'plan':
      return (value as PlannedPayment[]).map(planned).join('\n');
    default:
      return typeof value === 'object' ? partsOf(value) : String(value);
  }
}
