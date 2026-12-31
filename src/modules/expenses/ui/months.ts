/** Suivi mois par mois : ce qui est prélevé, et ce qui a changé depuis le mois d'avant */

import {
  currentLocale,
  formatDate,
  formatShortCents,
  formatter,
  localDay,
  tr,
} from '../../../sdk/ui';
import { dueDay, expenseTotals, shiftMonth, type Expense } from '../shared/expenses';

const fmt = formatter(currentLocale());
export const monthName = (month: string): string =>
  fmt.date(`${month}-01T12:00:00Z`, { month: 'long', year: 'numeric' }, { timeZone: 'UTC' });
export const shortMonth = (month: string): string =>
  fmt.date(`${month}-01T12:00:00Z`, { month: 'short' }, { timeZone: 'UTC' });

/** Au-delà, le plus ancien ne se lit plus */
const MOST = 60;
/** Mois à venir montrés après le mois en cours */
const AHEAD = 5;

export interface MonthBar {
  month: string;
  cents: number;
  /** Pas encore passé : des sorties prévues */
  planned: boolean;
}

/** Du premier mois avec une dépense aux prochains mois */
export function monthBars(expenses: readonly Expense[], current: string): MonthBar[] {
  const last = shiftMonth(current, AHEAD);
  const oldest = shiftMonth(last, 1 - MOST);
  const first = expenses
    .filter(({ included }) => included)
    .reduce(
      (min, { startsOn }) => (startsOn.slice(0, 7) < min ? startsOn.slice(0, 7) : min),
      current,
    );
  const bars: MonthBar[] = [];
  for (let month = first < oldest ? oldest : first; month <= last; month = shiftMonth(month, 1))
    bars.push({
      month,
      cents: expenseTotals(expenses, month).monthlyOutflowCents,
      planned: month > current,
    });
  return bars;
}

/** L'écart avec le mois d'avant, et d'où il vient. Vide quand le mois d'avant n'a rien. */
export function changeText(expenses: readonly Expense[], month: string): string {
  const before = shiftMonth(month, -1);
  const previous = expenseTotals(expenses, before).monthlyOutflowCents;
  if (!previous) return '';
  const delta = expenseTotals(expenses, month).monthlyOutflowCents - previous;
  const counted = expenses.filter(({ included }) => included);
  const names = (there: string, notThere: string) =>
    counted
      .filter((expense) => dueDay(expense, there) && !dueDay(expense, notThere))
      .map(({ name }) => name)
      .join(', ');
  const added = names(month, before);
  const gone = names(before, month);
  const facts = { amount: formatShortCents(Math.abs(delta)), month: monthName(before) };
  return [
    delta > 0
      ? tr('{amount} de plus qu’en {month}.', facts)
      : delta < 0
        ? tr('{amount} de moins qu’en {month}.', facts)
        : tr('Autant qu’en {month}.', facts),
    added && tr('En plus : {names}.', { names: added }),
    gone && tr('En moins : {names}.', { names: gone }),
  ]
    .filter(Boolean)
    .join(' ');
}

const endText = (endsOn: string): string =>
  endsOn > localDay()
    ? tr('Fin le {day}', { day: formatDate(endsOn) })
    : tr('Arrêtée le {day}', { day: formatDate(endsOn) });

/** Où en est la dépense, vue depuis ce mois-là */
export function whenText(expense: Expense, month: string): string {
  const { startsOn, endsOn, frequency } = expense;
  const due = dueDay(expense, month);
  if (due) return [formatDate(due), endsOn && endText(endsOn)].filter(Boolean).join(' · ');
  if (frequency === 'once') return formatDate(startsOn);
  if (month < startsOn.slice(0, 7)) return tr('Commence le {day}', { day: formatDate(startsOn) });
  for (let ahead = 1; ahead <= 12; ahead += 1) {
    const next = dueDay(expense, shiftMonth(month, ahead));
    if (next) return tr('Prochaine échéance le {day}', { day: formatDate(next) });
  }
  return endsOn ? endText(endsOn) : '';
}
