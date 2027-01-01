/** A contract: what it holds, what it lacks, and its payments. No screen here, no core. */

export const CLAUSES = ['services', 'providerTerms', 'clientTerms', 'endTerms'];
export const CLAUSE_MAX = 12_000;

/** Keeps the original day, limited to the last day of shorter months */
export function addMonths(day, months) {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0));
  last.setUTCDate(Math.min(date, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}
/** That day is already outside the contract; null: no commitment */
export const endOf = ({ startsOn, commitmentMonths }) =>
  startsOn && commitmentMonths ? addMonths(startsOn, commitmentMonths) : null;

export function totalsOf(lines) {
  const sum = (billing) =>
    lines
      .filter((line) => line.billing === billing)
      .reduce((total, { amountCents }) => total + amountCents, 0);
  return { onceCents: sum('once'), monthlyCents: sum('monthly'), yearlyCents: sum('yearly') };
}
/** A deposit of 0 or 100% is not one: everything is paid at once */
export function depositOf({ lines, depositPercent }) {
  const { onceCents } = totalsOf(lines);
  const deposit = Math.round((onceCents * depositPercent) / 100);
  return deposit < onceCents ? deposit : 0;
}

/** What is paid and when, in order. `kind`: deposit, balance, once, monthly, yearly. */
export function installments(contract) {
  const { startsOn, commitmentMonths, balanceOn, firstRecurringOn, lines } = contract;
  const { onceCents, monthlyCents, yearlyCents } = totalsOf(lines);
  const deposit = depositOf(contract);
  const end = endOf(contract);
  const regular = (kind, amountCents, every) =>
    Array.from({ length: end ? Math.ceil(commitmentMonths / every) : 0 }, (_, i) => ({
      kind,
      dueOn: addMonths(firstRecurringOn || startsOn, i * every),
      amountCents,
    })).filter(({ dueOn }) => dueOn < end);
  return [
    { kind: 'deposit', dueOn: startsOn, amountCents: deposit },
    {
      kind: deposit ? 'balance' : 'once',
      dueOn: balanceOn || startsOn,
      amountCents: onceCents - deposit,
    },
    ...regular('monthly', monthlyCents, 1),
    ...regular('yearly', yearlyCents, 12),
  ]
    .filter(({ amountCents }) => amountCents > 0)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

/** In English, like everything the core keeps about a sale: its screens translate it */
const LABELS = { deposit: 'Deposit', balance: 'Balance', once: 'Single payment' };
/** Once accepted, it tells the sale what is due and when (`plan` in core.sales.update) */
export const planOf = (contract) => ({
  startsOn: contract.startsOn,
  endsOn: endOf(contract),
  payments: installments(contract).map(({ kind, dueOn, amountCents }) => ({
    dueOn,
    amountCents,
    recurring: kind === 'monthly' || kind === 'yearly',
    label: LABELS[kind] ?? null,
  })),
});

const text = (value, max) =>
  String(value ?? '')
    .trim()
    .slice(0, max);
const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : null);
/** What is written in a contract, as we keep it. `lines`: a date with no amount to pay is useless. */
export function cleaned(form, lines) {
  const { onceCents, monthlyCents, yearlyCents } = totalsOf(lines);
  const months = text(form.commitmentMonths, 9);
  return {
    title: text(form.title, 200),
    language: form.language === 'en' ? 'en' : 'fr',
    startsOn: day(form.startsOn),
    commitmentMonths: months ? Number(months) : null,
    firstRecurringOn: monthlyCents + yearlyCents ? day(form.firstRecurringOn) : null,
    balanceOn: onceCents ? day(form.balanceOn) : null,
    // A clause that is too long is refused (problemOf) rather than cut
    ...Object.fromEntries(CLAUSES.map((clause) => [clause, text(form[clause]) || null])),
    client: {
      name: text(form.client?.name, 200),
      address: text(form.client?.address, 500) || null,
      email: text(form.client?.email, 200) || null,
      siret: text(form.client?.siret, 40) || null,
    },
  };
}

/** The first field that prevents saving it; null: all good */
export function problemOf(contract) {
  const { title, startsOn, commitmentMonths: months, firstRecurringOn, balanceOn } = contract;
  const { monthlyCents, yearlyCents } = totalsOf(contract.lines);
  if (!contract.seller?.address) return 'seller';
  if (!title) return 'title';
  if (!contract.client.name) return 'client';
  if (!startsOn) return 'startsOn';
  if (
    months === null
      ? monthlyCents + yearlyCents > 0
      : !(months % 1 === 0 && months >= 1 && months <= 120)
  )
    return 'months';
  if (firstRecurringOn && (firstRecurringOn < startsOn || firstRecurringOn >= endOf(contract)))
    return 'firstRecurringOn';
  if (balanceOn && balanceOn < startsOn) return 'balanceOn';
  if (!contract.services) return 'services';
  return CLAUSES.some((clause) => contract[clause]?.length > CLAUSE_MAX) ? 'long' : null;
}

/** What we ask the AI for a clause */
const SECTIONS = {
  services: 'Services and deliverables of the contract',
  providerTerms: 'Terms and obligations of the provider',
  clientTerms: 'Terms and obligations of the client',
  endTerms: 'End of the contract, renewal and termination',
};
export const writingRequest = ({ clause, instructions, current, sold }) => ({
  system: [
    'Write only the section asked for, for a business document, in the language of `instructions`.',
    'Keep the facts you are given, above all quantities, deadlines and commitments.',
    'Make up no obligation, legal clause, penalty, amount, date or feature.',
    'If a detail is missing, leave it out, or write “[to be specified]” in that same language when it is essential.',
    'Structure the text with short paragraphs, ## headings, and - or numbered lists.',
    'To highlight a passage, use **bold** or _italic_. No HTML and no table.',
    `The text must not exceed ${CLAUSE_MAX} characters.`,
  ].join(' '),
  prompt: JSON.stringify({ section: SECTIONS[clause], instructions, current, context: sold }),
});
