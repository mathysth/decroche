/** Ce qu'on lit d'un contrat à l'écran. Le contrat lui-même est toujours en français (parts/Document.vue). */
import { date, money, t } from 'decroche';

import { totalsOf } from './contracts.js';

export const CLAUSE_LABELS = {
  services: t('Prestations prévues'),
  providerTerms: t('Conditions du prestataire'),
  clientTerms: t('Conditions du client'),
  endTerms: t('Fin, renouvellement et résiliation'),
};
export const KIND_LABELS = {
  deposit: t('Acompte'),
  balance: t('Solde'),
  once: t('Paiement unique'),
  monthly: t('Mensualité'),
  yearly: t('Échéance annuelle'),
};
/** Pour chaque réponse de problemOf */
export const PROBLEMS = {
  seller: t('Remplis d’abord tes coordonnées.'),
  title: t('Donne un intitulé au contrat.'),
  client: t('Indique le nom du client.'),
  startsOn: t('Indique le début du contrat.'),
  months: t('Indique l’engagement en mois, de 1 à 120.'),
  firstRecurringOn: t('La première échéance doit être comprise dans la durée d’engagement.'),
  balanceOn: t('Le solde ou le paiement unique ne peut pas précéder le début du contrat.'),
  services: t('Écris les prestations prévues.'),
  long: t('Une clause dépasse 12 000 caractères.'),
};

export function amountsText(lines) {
  const { onceCents, monthlyCents, yearlyCents } = totalsOf(lines);
  return [
    onceCents && t('{amount} une fois', { amount: money(onceCents) }),
    monthlyCents && t('{amount} par mois', { amount: money(monthlyCents) }),
    yearlyCents && t('{amount} par an', { amount: money(yearlyCents) }),
  ]
    .filter(Boolean)
    .join(', ');
}
export const statusText = ({ finalizedAt, acceptedOn }) =>
  acceptedOn
    ? t('Accepté le {date}', { date: date(acceptedOn) })
    : finalizedAt
      ? t('Validé, en attente d’acceptation')
      : t('Brouillon');
