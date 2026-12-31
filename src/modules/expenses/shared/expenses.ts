export const EXPENSE_FREQUENCIES = ['monthly', 'yearly', 'once'] as const;
export type ExpenseFrequency = (typeof EXPENSE_FREQUENCIES)[number];

export interface ExpenseInput {
  name: string;
  amountCents: number;
  frequency: ExpenseFrequency;
  startsOn: string;
  endsOn: string | null;
  included: boolean;
}

export interface Expense extends ExpenseInput {
  id: number;
}

/** Mois « AAAA-MM » décalé de `delta` mois */
export function shiftMonth(month: string, delta: number): string {
  const date = new Date(0);
  date.setUTCFullYear(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1);
  return date.toISOString().slice(0, 7);
}

/** Dernier jour réel si la date de prélèvement n'existe pas dans ce mois (ex. le 31 en février). */
function dueDate(month: string, startsOn: string): string {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const date = new Date(0);
  date.setUTCFullYear(year, monthNumber, 0);
  const last = date.getUTCDate();
  const day = Math.min(Number(startsOn.slice(8, 10)), last);
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** Jour où la dépense est prélevée ce mois-là ; null si elle ne l'est pas */
export function dueDay(
  { frequency, startsOn, endsOn }: Pick<ExpenseInput, 'frequency' | 'startsOn' | 'endsOn'>,
  month: string,
): string | null {
  const firstMonth = startsOn.slice(0, 7);
  if (month < firstMonth) return null;
  if (frequency === 'once' && month !== firstMonth) return null;
  if (frequency === 'yearly' && month.slice(5) !== firstMonth.slice(5)) return null;
  const day = dueDate(month, startsOn);
  return endsOn && day > endsOn ? null : day;
}

export function expenseTotals(expenses: readonly ExpenseInput[], month: string) {
  let monthly = 0;
  let yearly = 0;
  let recurringDueCents = 0;
  let oneOffCents = 0;

  for (const expense of expenses) {
    const { included, frequency, amountCents, startsOn, endsOn } = expense;
    if (!included) continue;
    const due = dueDay(expense, month) ? amountCents : 0;
    if (frequency === 'once') {
      oneOffCents += due;
      continue;
    }
    recurringDueCents += due;
    if (month < startsOn.slice(0, 7) || (endsOn && month > endsOn.slice(0, 7))) continue;
    if (frequency === 'monthly') monthly += amountCents;
    else yearly += amountCents;
  }

  return {
    averageRecurringCents: monthly + Math.round(yearly / 12),
    recurringDueCents,
    oneOffCents,
    monthlyOutflowCents: recurringDueCents + oneOffCents,
  };
}
