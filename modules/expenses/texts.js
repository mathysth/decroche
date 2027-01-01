/** An expense and its months, put into words */
import { date, money, month as monthName, t, today } from 'decroche';

import { dueDay, shiftMonth, totalsOf } from './expenses.js';

export const FREQUENCY_LABELS = {
  monthly: t('Per month'),
  yearly: t('Per year'),
  once: t('Once'),
};

/** The difference with the month before, and where it comes from. Empty when the month before has nothing. */
export function changeText(expenses, month) {
  const before = shiftMonth(month, -1);
  const previous = totalsOf(expenses, before).outflowCents;
  if (!previous) return '';
  const delta = totalsOf(expenses, month).outflowCents - previous;
  const names = (there, notThere) =>
    expenses
      .filter((expense) => expense.included && dueDay(expense, there) && !dueDay(expense, notThere))
      .map(({ name }) => name)
      .join(', ');
  const added = names(month, before);
  const gone = names(before, month);
  const facts = { amount: money(Math.abs(delta)), month: monthName(before) };
  return [
    delta > 0
      ? t('{amount} more than in {month}.', facts)
      : delta < 0
        ? t('{amount} less than in {month}.', facts)
        : t('Same as in {month}.', facts),
    added && t('New: {names}.', { names: added }),
    gone && t('Gone: {names}.', { names: gone }),
  ]
    .filter(Boolean)
    .join(' ');
}

const endText = (endsOn) =>
  endsOn > today()
    ? t('Ends {day}', { day: date(endsOn) })
    : t('Stopped {day}', { day: date(endsOn) });

/** “Monthly, 5 Dec 2026”, “Yearly. Starts on 1 Jan 2027”: where the expense stands, seen from that month */
export function whenText(expense, month) {
  const often = FREQUENCY_LABELS[expense.frequency];
  const { day, note } = whenOf(expense, month);
  return [day ? `${often}, ${day}` : often, note].filter(Boolean).join('. ');
}
function whenOf(expense, month) {
  const { startsOn, endsOn, frequency } = expense;
  const due = dueDay(expense, month);
  if (due) return { day: date(due), note: endsOn && endText(endsOn) };
  if (frequency === 'once') return { day: date(startsOn) };
  if (month < startsOn.slice(0, 7)) return { note: t('Starts {day}', { day: date(startsOn) }) };
  for (let ahead = 1; ahead <= 12; ahead += 1) {
    const next = dueDay(expense, shiftMonth(month, ahead));
    if (next) return { note: t('Next payment {day}', { day: date(next) }) };
  }
  return { note: endsOn && endText(endsOn) };
}
