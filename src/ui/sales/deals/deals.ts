/** Sales arranged by what needs doing: each is in only one place, for the most urgent thing */
import { tr } from '../../../shared/i18n';
import { saleTotals, type Sale, type SalesSummary } from '../../../shared/sales';
import type { MenuItem } from '../../components/ui/UiMenu.vue';
import { saleLinks } from '../../modules/registry';
import { formatShortCents, plural } from '../../format';

export type DealGroup = 'due' | 'quoted' | 'signed' | 'todo' | 'settled' | 'lost';

export function groupOf(sale: Sale): DealGroup {
  if (sale.status === 'lost') return 'lost';
  if (sale.status === 'proposed') {
    if (sale.quotes[0]?.signedAt) return 'signed';
    return sale.quotes.length ? 'quoted' : 'todo';
  }
  if (saleTotals(sale).dueCents > 0) return 'due';
  return sale.status === 'sold' || sale.status === 'in_progress' ? 'todo' : 'settled';
}

/**
 * How long it has been waiting: its unanswered quote, otherwise the day of the sale; empty if nothing has gone out yet
 */
const waitingSince = ({ status, quotes, soldOn }: Sale): string =>
  (status === 'proposed' ? quotes[0]?.issuedOn : soldOn) ?? '';
/** Oldest first: that is the one to follow up */
export const byWait = (a: Sale, b: Sale): number =>
  waitingSince(a).localeCompare(waitingSince(b)) || a.id - b.id;

export type SaleAction =
  | 'payment'
  | 'quote'
  | 'openQuote'
  | 'accept'
  | 'deliver'
  | 'lose'
  | 'edit'
  | 'remove'
  /** Added by a module: “<module>:<action>” */
  | (string & {});

/** The next action. A salesperson records neither payment nor quote: they only move the sale forward. */
export function nextAction(sale: Sale, admin: boolean): SaleAction | null {
  switch (groupOf(sale)) {
    case 'due':
      return admin ? 'payment' : null;
    case 'quoted':
    case 'signed':
      return 'accept';
    case 'todo':
      if (sale.status !== 'proposed') return 'deliver';
      return admin ? 'quote' : 'accept';
    default:
      return null;
  }
}

type SaleMenuItem = MenuItem & { key: SaleAction };

/** The next action, visible, and the others in a menu */
export function saleMenu(
  sale: Sale,
  admin: boolean,
): { next: SaleMenuItem | undefined; others: SaleMenuItem[] } {
  const quote = sale.quotes[0];
  const proposed = sale.status === 'proposed';
  const underway = sale.status === 'sold' || sale.status === 'in_progress';
  const items: (SaleMenuItem | false | undefined)[] = [
    admin && { key: 'payment', label: tr('Record a payment'), icon: 'euro' },
    admin &&
      quote && {
        key: 'openQuote',
        label: tr('Open quote {number}', { number: quote.number }),
        icon: 'file',
      },
    admin && {
      key: 'quote',
      label: quote ? tr('Edit quote') : tr('Create the quote'),
      icon: 'plus',
    },
    ...saleLinks(sale)
      .filter(({ adminOnly }) => admin || !adminOnly)
      .map(({ key, label, icon }) => ({ key, label, icon })),
    proposed && { key: 'accept', label: tr('Mark as accepted'), icon: 'check' },
    proposed && { key: 'lose', label: tr('Mark as lost'), icon: 'x' },
    underway && { key: 'deliver', label: tr('Mark as delivered'), icon: 'check' },
    { key: 'edit', label: tr('Edit the sale'), icon: 'edit' },
    admin && {
      key: 'remove',
      label: tr('Delete the sale'),
      icon: 'trash',
      danger: true,
      separated: true,
    },
  ];
  const shown = items.filter((item) => !!item);
  const key = nextAction(sale, admin);
  return {
    next: shown.find((item) => item.key === key),
    others: shown.filter((item) => item.key !== key),
  };
}

/** The answer, at the top of the page */
export function headline(dueCents: number, quotes: number): string {
  const amount = formatShortCents(dueCents);
  const waiting =
    quotes === 1
      ? tr('one quote is waiting for an answer')
      : tr('{count} quotes are waiting for an answer', { count: quotes });
  if (dueCents > 0)
    return quotes
      ? tr('{amount} to collect, and {waiting}.', { amount, waiting })
      : tr('{amount} to collect.', { amount });
  return quotes
    ? tr('Nothing to collect, and {waiting}.', { waiting })
    : tr('Nothing to collect, and no quotes waiting for an answer.');
}

export function monthLine(summary: SalesSummary): string {
  const month = tr('This month: {collected} collected, {sold} sold excluding subscriptions.', {
    collected: formatShortCents(summary.collectedMonthCents),
    sold: formatShortCents(summary.soldMonthCents),
  });
  if (!summary.subscribers) return month;
  return `${month} ${tr('Subscriptions bring in {amount} per month, from {clients}.', {
    amount: formatShortCents(summary.recurringMonthlyCents),
    clients: plural(summary.subscribers, 'client'),
  })}`;
}
