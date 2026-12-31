/** Affichage des ventes */
import { currentLocale, tr } from '../shared/i18n';
import type { LineTotals, SaleStatus, SaleTotals } from '../shared/sales';
import { formatShortCents } from './format';

/** Le point de couleur devant l'avancement */
export const SALE_STATUS_DOTS: Record<SaleStatus, string> = {
  proposed: 'var(--st-rappeler)',
  sold: 'var(--st-interesse)',
  in_progress: 'var(--st-interesse)',
  delivered: 'var(--st-lien_envoye)',
  ended: 'var(--st-pas_interesse)',
  lost: 'var(--st-pas_interesse)',
};

/** Jour civil du navigateur, AAAA-MM-JJ */
export function localDay(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** Dernier jour qu'on peut noter : demain, parce qu'il l'est déjà en Australie quand la journée finit ici */
export const latestDay = (): string => localDay(new Date(Date.now() + 24 * 60 * 60 * 1000));

/** « 490 € + 49 € / mois » */
export function totalsText(totals: LineTotals): string {
  const parts = [
    totals.onceCents > 0 && formatShortCents(totals.onceCents),
    totals.monthlyCents > 0 &&
      tr('{amount} / mois', { amount: formatShortCents(totals.monthlyCents) }),
    totals.yearlyCents > 0 && tr('{amount} / an', { amount: formatShortCents(totals.yearlyCents) }),
  ].filter(Boolean);
  return parts.join(' + ') || formatShortCents(0);
}

/** Ce qu'il doit encore sur ce qui est vendu une fois : « Il reste 445 € à payer sur 890 €. » */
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

/** Montant en centimes → texte d'un champ : « 490 », « 490,50 » (« 490.50 » en anglais) */
export function eurosInput(cents: number): string {
  if (cents % 100 === 0) return String(cents / 100);
  const text = (cents / 100).toFixed(2);
  return currentLocale() === 'fr' ? text.replace('.', ',') : text;
}
