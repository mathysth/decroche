/** Une dépense et ses mois, dits avec des mots */
import { date, money, month as monthName, t, today } from 'decroche';

import { dueDay, shiftMonth, totalsOf } from './expenses.js';

export const FREQUENCY_LABELS = {
  monthly: t('Par mois'),
  yearly: t('Par an'),
  once: t('Une fois'),
};

/** L'écart avec le mois d'avant, et d'où il vient. Vide quand le mois d'avant n'a rien. */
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
      ? t('{amount} de plus qu’en {month}.', facts)
      : delta < 0
        ? t('{amount} de moins qu’en {month}.', facts)
        : t('Autant qu’en {month}.', facts),
    added && t('En plus : {names}.', { names: added }),
    gone && t('En moins : {names}.', { names: gone }),
  ]
    .filter(Boolean)
    .join(' ');
}

const endText = (endsOn) =>
  endsOn > today()
    ? t('Fin le {day}', { day: date(endsOn) })
    : t('Arrêtée le {day}', { day: date(endsOn) });

/** « Par mois, 5 déc. 2026 », « Par an. Commence le 1 janv. 2027 » : où en est la dépense, vue depuis ce mois-là */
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
  if (month < startsOn.slice(0, 7))
    return { note: t('Commence le {day}', { day: date(startsOn) }) };
  for (let ahead = 1; ahead <= 12; ahead += 1) {
    const next = dueDay(expense, shiftMonth(month, ahead));
    if (next) return { note: t('Prochaine échéance le {day}', { day: date(next) }) };
  }
  return { note: endsOn && endText(endsOn) };
}
