/** Sales display */
import { currentLocale, tr } from '../shared/i18n';
import type { LineTotals, SaleStatus, SaleTotals } from '../shared/sales';
import { formatShortCents } from './format';

/** The colored dot before the progress */
export const SALE_STATUS_DOTS: Record<SaleStatus, string> = {
  proposed: 'var(--st-rappeler)',
  sold: 'var(--st-interesse)',
  in_progress: 'var(--st-interesse)',
  delivered: 'var(--st-lien_envoye)',
  ended: 'var(--st-pas_interesse)',
  lost: 'var(--st-pas_interesse)',
};

/** Browser's calendar day, YYYY-MM-DD */
export function localDay(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** Latest day that can be recorded: tomorrow, because it is already tomorrow in Australia when the day ends here */
export const latestDay = (): string => localDay(new Date(Date.now() + 24 * 60 * 60 * 1000));

/** “490 € + 49 € / month” */
export function totalsText(totals: LineTotals): string {
  const parts = [
    totals.onceCents > 0 && formatShortCents(totals.onceCents),
    totals.monthlyCents > 0 &&
      tr('{amount} / mois', { amount: formatShortCents(totals.monthlyCents) }),
    totals.yearlyCents > 0 && tr('{amount} / an', { amount: formatShortCents(totals.yearlyCents) }),
  ].filter(Boolean);
  return parts.join(' + ') || formatShortCents(0);
}

/** What they still owe on what is sold once: “445 € left to pay out of 890 €.” */
export function leftText(totals: SaleTotals): string {
  const total = formatShortCents(totals.onceCents);
  const left = totals.onceCents - totals.paidOnceCents;
  if (left > 0)
    return totals.paidOnceCents > 0
      ? tr('Il reste {left} à payer sur {total}.', { left: formatShortCents(left), total })
      : tr('{total} à payer en tout.', { total });
  return totals.monthlyCents + totals.yearlyCents > 0
    ? tr('Tout est payé, hors abonnement.')
    : tr('Tout est payé.');
}

/** Amount in cents → field text: “490”, “490,50” (“490.50” in English) */
export function eurosInput(cents: number): string {
  if (cents % 100 === 0) return String(cents / 100);
  const text = (cents / 100).toFixed(2);
  return currentLocale() === 'fr' ? text.replace('.', ',') : text;
}
