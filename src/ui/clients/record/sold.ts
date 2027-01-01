/** A client's sales in two or three sentences: what they bought, what they owe, what awaits their answer */
import { formatter } from '../../../shared/base';

import { currentLocale, tr } from '../../../shared/i18n';
import { isConcluded, saleTotals, type Sale, type SaleTotals } from '../../../shared/sales';
import { leftText, totalsText } from '../../sales';

/** Beyond that, the sentence no longer reads at a glance */
const NAMED = 3;

/** “Website, Subscription and Photo shoot”, each once */
function whatIn(sales: readonly Sale[]): string {
  const labels = [...new Set(sales.flatMap(({ lines }) => lines.map(({ label }) => label)))];
  const more = labels.length - NAMED;
  return formatter(currentLocale()).list(
    more > 1 ? [...labels.slice(0, NAMED), tr('{more} autres choses', { more })] : labels,
  );
}

const sum = (sales: readonly Sale[], key: keyof SaleTotals): number =>
  sales.reduce((total, sale) => total + saleTotals(sale)[key], 0);

export function soldText(sales: readonly Sale[]): string {
  const bought = sales.filter(({ status }) => isConcluded(status));
  const running = bought.filter(({ status }) => status !== 'ended');
  const proposed = sales.filter(({ status }) => status === 'proposed');
  const sentences: string[] = [];

  if (running.length) sentences.push(tr('Il a acheté : {what}.', { what: whatIn(running) }));
  else if (bought.length)
    sentences.push(tr('Il avait acheté : {what}. Il a arrêté depuis.', { what: whatIn(bought) }));

  const onceCents = sum(bought, 'onceCents');
  if (onceCents) {
    // Sale by sale: one overpaid doesn't erase what another is waiting for. `dueCents` doesn't help here: with a
    // payment schedule, it only counts what has already fallen due, and an upcoming balance would pass as paid
    const paidOnceCents = bought.map(saleTotals).reduce((total, sale) => {
      return total + Math.min(sale.onceCents, sale.paidOnceCents);
    }, 0);
    const none = { monthlyCents: 0, yearlyCents: 0, paidRecurringCents: 0, dueCents: 0 };
    sentences.push(leftText({ ...none, onceCents, paidOnceCents }));
  }
  const subscription = {
    onceCents: 0,
    monthlyCents: sum(running, 'monthlyCents'),
    yearlyCents: sum(running, 'yearlyCents'),
  };
  if (subscription.monthlyCents + subscription.yearlyCents)
    sentences.push(tr('Son abonnement : {amount}.', { amount: totalsText(subscription) }));

  if (proposed.length)
    sentences.push(tr('Il n’a pas encore dit oui pour : {what}.', { what: whatIn(proposed) }));
  if (!sentences.length) sentences.push(tr('Il n’a pas voulu : {what}.', { what: whatIn(sales) }));
  return sentences.join(' ');
}
