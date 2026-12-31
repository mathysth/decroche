/** Les ventes rangées par ce qu'il y a à faire : chacune n'est qu'à un endroit, pour la chose la plus pressée */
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

/** Depuis quand elle attend : son devis sans réponse, sinon le jour de la vente ; vide si rien n'est encore parti */
const waitingSince = ({ status, quotes, soldOn }: Sale): string =>
  (status === 'proposed' ? quotes[0]?.issuedOn : soldOn) ?? '';
/** La plus ancienne d'abord : c'est elle qu'on relance */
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
  /** Ajouté par un module : « <module>:<geste> » */
  | (string & {});

/** Le geste suivant. Un commercial ne note ni paiement ni devis : il fait seulement avancer la vente. */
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

/** Le geste suivant, visible, et les autres dans un menu */
export function saleMenu(
  sale: Sale,
  admin: boolean,
): { next: SaleMenuItem | undefined; others: SaleMenuItem[] } {
  const quote = sale.quotes[0];
  const proposed = sale.status === 'proposed';
  const underway = sale.status === 'sold' || sale.status === 'in_progress';
  const items: (SaleMenuItem | false | undefined)[] = [
    admin && { key: 'payment', label: tr('Noter un paiement'), icon: 'euro' },
    admin &&
      quote && {
        key: 'openQuote',
        label: tr('Ouvrir le devis {number}', { number: quote.number }),
        icon: 'file',
      },
    admin && {
      key: 'quote',
      label: quote ? tr('Modifier le devis') : tr('Créer le devis'),
      icon: 'plus',
    },
    ...saleLinks(sale)
      .filter(({ adminOnly }) => admin || !adminOnly)
      .map(({ key, label, icon }) => ({ key, label, icon })),
    proposed && { key: 'accept', label: tr('Marquer accepté'), icon: 'check' },
    proposed && { key: 'lose', label: tr('Marquer perdu'), icon: 'x' },
    underway && { key: 'deliver', label: tr('Marquer livré'), icon: 'check' },
    { key: 'edit', label: tr('Modifier la vente'), icon: 'edit' },
    admin && {
      key: 'remove',
      label: tr('Supprimer la vente'),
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

/** La réponse, en tête de page */
export function headline(dueCents: number, quotes: number): string {
  const amount = formatShortCents(dueCents);
  const waiting =
    quotes === 1
      ? tr('un devis attend une réponse')
      : tr('{count} devis attendent une réponse', { count: quotes });
  if (dueCents > 0)
    return quotes
      ? tr('{amount} à encaisser, et {waiting}.', { amount, waiting })
      : tr('{amount} à encaisser.', { amount });
  return quotes
    ? tr('Rien à encaisser, et {waiting}.', { waiting })
    : tr('Rien à encaisser, et aucun devis n’attend de réponse.');
}

export function monthLine(summary: SalesSummary): string {
  const month = tr('Ce mois-ci : {collected} encaissés, {sold} vendus hors abonnements.', {
    collected: formatShortCents(summary.collectedMonthCents),
    sold: formatShortCents(summary.soldMonthCents),
  });
  if (!summary.subscribers) return month;
  return `${month} ${tr('Les abonnements font {amount} par mois, chez {clients}.', {
    amount: formatShortCents(summary.recurringMonthlyCents),
    clients: plural(summary.subscribers, 'client'),
  })}`;
}
