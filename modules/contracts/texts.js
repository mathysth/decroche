/** What the screen says about a contract. What the contract itself says is in document-words.js. */
import { date, money, t } from 'decroche';

import { totalsOf } from './contracts.js';

export const CLAUSE_LABELS = {
  services: t('Services included'),
  providerTerms: t('Provider’s terms'),
  clientTerms: t('Client’s terms'),
  endTerms: t('End, renewal and termination'),
};
export const KIND_LABELS = {
  deposit: t('Deposit'),
  balance: t('Balance'),
  once: t('Single payment'),
  monthly: t('Monthly payment'),
  yearly: t('Yearly payment'),
};
/** For each answer of problemOf */
export const PROBLEMS = {
  seller: t('Fill in your details first.'),
  title: t('Give the contract a title.'),
  client: t('Enter the client’s name.'),
  startsOn: t('Enter the contract start date.'),
  months: t('Enter the commitment in months, from 1 to 120.'),
  firstRecurringOn: t('The first due date must fall within the commitment period.'),
  balanceOn: t('The balance or single payment cannot be due before the contract starts.'),
  services: t('Write the services included.'),
  long: t('A clause is over 12,000 characters.'),
};

export function amountsText(lines) {
  const { onceCents, monthlyCents, yearlyCents } = totalsOf(lines);
  return [
    onceCents && t('{amount} once', { amount: money(onceCents) }),
    monthlyCents && t('{amount} per month', { amount: money(monthlyCents) }),
    yearlyCents && t('{amount} per year', { amount: money(yearlyCents) }),
  ]
    .filter(Boolean)
    .join(', ');
}
export const statusText = ({ finalizedAt, acceptedOn }) =>
  acceptedOn
    ? t('Accepted on {date}', { date: date(acceptedOn) })
    : finalizedAt
      ? t('Finalized, waiting for acceptance')
      : t('Draft');
