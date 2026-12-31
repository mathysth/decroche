import {
  depositCents,
  lineTotals,
  type QuoteContent,
  type Sale,
  type SalePayment,
} from '../../../sdk/shared.js';

export interface ContractTerms {
  title: string;
  startsOn: string;
  commitmentMonths: number | null;
  firstRecurringOn: string | null;
  balanceOn: string | null;
  services: string;
  providerTerms: string | null;
  clientTerms: string | null;
  endTerms: string | null;
}

export const CONTRACT_TEXT_FIELDS = [
  'services',
  'providerTerms',
  'clientTerms',
  'endTerms',
] as const;
export type ContractTextField = (typeof CONTRACT_TEXT_FIELDS)[number];
export type ContractTemplates = Partial<Record<ContractTextField, string>>;
export const CONTRACT_TEXT_MAX = 12_000;

/** `sale.modules.contracts` */
export interface SaleContractSummary {
  title: string;
  finalizedAt: string | null;
  acceptedOn: string | null;
  signedAt: string | null;
}

export interface SaleContract extends SaleContractSummary, ContractTerms {
  version: number;
  quoteId: number | null;
  quoteNumber: string | null;
  content: QuoteContent;
}

export type InstallmentKind = 'deposit' | 'balance' | 'once' | 'monthly' | 'yearly';

export interface ContractInstallment {
  kind: InstallmentKind;
  dueOn: string;
  amountCents: number;
}

export const isRecurringInstallment = (kind: InstallmentKind) =>
  kind === 'monthly' || kind === 'yearly';

/** Garde le jour d'origine, borné au dernier jour des mois plus courts. */
export function addContractMonths(day: string, months: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  const originalDay = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  date.setUTCDate(Math.min(originalDay, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export const contractEnd = ({ startsOn, commitmentMonths }: ContractTerms): string | null =>
  commitmentMonths === null ? null : addContractMonths(startsOn, commitmentMonths);

export function contractInstallments(
  terms: ContractTerms,
  content: QuoteContent,
): ContractInstallment[] {
  const totals = lineTotals(content.lines);
  const deposit = depositCents(totals.onceCents, content.depositPercent);
  const rows: ContractInstallment[] = [];
  if (deposit > 0 && deposit < totals.onceCents) {
    rows.push({ kind: 'deposit', dueOn: terms.startsOn, amountCents: deposit });
    rows.push({
      kind: 'balance',
      dueOn: terms.balanceOn ?? terms.startsOn,
      amountCents: totals.onceCents - deposit,
    });
  } else if (totals.onceCents > 0) {
    rows.push({
      kind: 'once',
      dueOn: terms.balanceOn ?? terms.startsOn,
      amountCents: totals.onceCents,
    });
  }

  const end = contractEnd(terms);
  const first = terms.firstRecurringOn ?? terms.startsOn;
  if (end && terms.commitmentMonths !== null) {
    for (const [kind, amountCents, interval] of [
      ['monthly', totals.monthlyCents, 1],
      ['yearly', totals.yearlyCents, 12],
    ] as const) {
      if (!amountCents) continue;
      for (let month = 0; month < terms.commitmentMonths; month += interval) {
        const dueOn = addContractMonths(first, month);
        if (dueOn >= end) break;
        rows.push({ kind, dueOn, amountCents });
      }
    }
  }

  return rows.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

/** Un versement est imputé aux échéances les plus anciennes de sa catégorie. */
export function trackContract(
  terms: ContractTerms,
  content: QuoteContent,
  payments: readonly SalePayment[],
  asOf: string,
) {
  let once = 0;
  let recurring = 0;
  for (const payment of payments) {
    if (payment.paidOn > asOf) continue;
    if (payment.recurring) recurring += payment.amountCents;
    else once += payment.amountCents;
  }

  return contractInstallments(terms, content).map((row) => {
    const regular = isRecurringInstallment(row.kind);
    const paidCents = Math.min(row.amountCents, regular ? recurring : once);
    if (regular) recurring -= paidCents;
    else once -= paidCents;
    return { ...row, paidCents, remainingCents: row.amountCents - paidCents };
  });
}

export const contractOf = (sale: Pick<Sale, 'modules'>): SaleContractSummary | null =>
  (sale.modules?.contracts as SaleContractSummary | null | undefined) ?? null;
