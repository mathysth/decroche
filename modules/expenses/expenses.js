/** An expense: { name, amountCents, frequency: 'monthly' | 'yearly' | 'once', startsOn, endsOn, included } */
export const FREQUENCIES = ['monthly', 'yearly', 'once'];

/** “2026-03” moved by `delta` months */
export function shiftMonth(month, delta) {
  const date = new Date(0);
  date.setUTCFullYear(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1);
  return date.toISOString().slice(0, 7);
}

/** Last real day if the date does not exist in that month: the 31st in February */
function dayIn(month, startsOn) {
  const date = new Date(0);
  date.setUTCFullYear(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0);
  const day = Math.min(Number(startsOn.slice(8, 10)), date.getUTCDate());
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** The day the expense is charged that month; null if it is not */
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
    /** Yearly costs spread over twelve months */
    averageCents: monthly + Math.round(yearly / 12),
    recurringCents,
    onceCents,
    outflowCents: recurringCents + onceCents,
  };
}

/** Beyond this, the oldest is no longer readable */
const MOST = 60;
/** Future months shown after the current one */
const AHEAD = 5;

/** From the first month with an expense to the coming months; `planned`: not there yet */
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

/** Tidied up before being kept; a sentence if something is wrong */
export function clean(input) {
  const name = String(input?.name ?? '').trim();
  const { amountCents, frequency, startsOn, included = true } = input ?? {};
  const endsOn = frequency === 'once' ? null : input?.endsOn || null;
  if (!name || name.length > 160) throw new Error('Give the expense a name.');
  if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > 999_999_999)
    throw new Error('This amount isn’t valid.');
  if (!FREQUENCIES.includes(frequency)) throw new Error('This frequency isn’t valid.');
  if (!isDay(startsOn)) throw new Error('This date isn’t valid.');
  if (endsOn !== null && (!isDay(endsOn) || endsOn < startsOn))
    throw new Error('The end date can’t be before the first payment.');
  return { name, amountCents, frequency, startsOn, endsOn, included: included !== false };
}
