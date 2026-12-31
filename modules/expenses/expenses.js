/** Une dépense : { name, amountCents, frequency: 'monthly' | 'yearly' | 'once', startsOn, endsOn, included } */
export const FREQUENCIES = ['monthly', 'yearly', 'once'];

/** « 2026-03 » décalé de `delta` mois */
export function shiftMonth(month, delta) {
  const date = new Date(0);
  date.setUTCFullYear(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1);
  return date.toISOString().slice(0, 7);
}

/** Dernier jour réel si la date n'existe pas dans ce mois : le 31 en février */
function dayIn(month, startsOn) {
  const date = new Date(0);
  date.setUTCFullYear(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0);
  const day = Math.min(Number(startsOn.slice(8, 10)), date.getUTCDate());
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** Jour où la dépense est prélevée ce mois-là ; null si elle ne l'est pas */
export function dueDay({ frequency, startsOn, endsOn }, month) {
  const first = startsOn.slice(0, 7);
  if (month < first) return null;
  if (frequency === 'once' && month !== first) return null;
  if (frequency === 'yearly' && month.slice(5) !== first.slice(5)) return null;
  const day = dayIn(month, startsOn);
  return endsOn && day > endsOn ? null : day;
}

export function totalsOf(expenses, month) {
  let monthly = 0;
  let yearly = 0;
  let recurringCents = 0;
  let onceCents = 0;
  for (const expense of expenses) {
    const { included, frequency, amountCents, startsOn, endsOn } = expense;
    if (!included) continue;
    const due = dueDay(expense, month) ? amountCents : 0;
    if (frequency === 'once') {
      onceCents += due;
      continue;
    }
    recurringCents += due;
    if (month < startsOn.slice(0, 7) || (endsOn && month > endsOn.slice(0, 7))) continue;
    if (frequency === 'monthly') monthly += amountCents;
    else yearly += amountCents;
  }
  return {
    /** Les frais annuels répartis sur douze mois */
    averageCents: monthly + Math.round(yearly / 12),
    recurringCents,
    onceCents,
    outflowCents: recurringCents + onceCents,
  };
}

/** Au-delà, le plus ancien ne se lit plus */
const MOST = 60;
/** Mois à venir montrés après le mois en cours */
const AHEAD = 5;

/** Du premier mois avec une dépense aux prochains mois ; `planned` : pas encore passé */
export function monthBars(expenses, current) {
  const last = shiftMonth(current, AHEAD);
  const oldest = shiftMonth(last, 1 - MOST);
  const first = expenses
    .filter(({ included }) => included)
    .map(({ startsOn }) => startsOn.slice(0, 7))
    .reduce((min, month) => (month < min ? month : min), current);
  const bars = [];
  for (let month = first < oldest ? oldest : first; month <= last; month = shiftMonth(month, 1))
    bars.push({
      month,
      cents: totalsOf(expenses, month).outflowCents,
      planned: month > current,
    });
  return bars;
}

const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Remise au propre avant d'être gardée ; une phrase si quelque chose ne va pas */
export function clean(input) {
  const name = String(input?.name ?? '').trim();
  const { amountCents, frequency, startsOn, included = true } = input ?? {};
  const endsOn = frequency === 'once' ? null : input?.endsOn || null;
  if (!name || name.length > 160) throw new Error('Donne un nom à la dépense.');
  if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > 999_999_999)
    throw new Error('Ce montant n’est pas valable.');
  if (!FREQUENCIES.includes(frequency)) throw new Error('Cette fréquence n’est pas valable.');
  if (!isDay(startsOn)) throw new Error('Cette date n’est pas valable.');
  if (endsOn !== null && (!isDay(endsOn) || endsOn < startsOn))
    throw new Error('La date de fin doit être à partir de la première échéance.');
  return { name, amountCents, frequency, startsOn, endsOn, included: included !== false };
}
