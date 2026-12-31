/** Un contrat : ce qu'il contient, ce qui lui manque, et ses échéances. Pas d'écran ici, pas de core. */

export const CLAUSES = ['services', 'providerTerms', 'clientTerms', 'endTerms'];
export const CLAUSE_MAX = 12_000;

/** Garde le jour d'origine, borné au dernier jour des mois plus courts */
export function addMonths(day, months) {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0));
  last.setUTCDate(Math.min(date, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}
/** Ce jour-là est déjà hors contrat ; null : sans engagement */
export const endOf = ({ startsOn, commitmentMonths }) =>
  startsOn && commitmentMonths ? addMonths(startsOn, commitmentMonths) : null;

export function totalsOf(lines) {
  const sum = (billing) =>
    lines
      .filter((line) => line.billing === billing)
      .reduce((total, { amountCents }) => total + amountCents, 0);
  return { onceCents: sum('once'), monthlyCents: sum('monthly'), yearlyCents: sum('yearly') };
}
/** Un acompte de 0 ou de 100 % n'en est pas un : tout se paie en une fois */
export function depositOf({ lines, depositPercent }) {
  const { onceCents } = totalsOf(lines);
  const deposit = Math.round((onceCents * depositPercent) / 100);
  return deposit < onceCents ? deposit : 0;
}

/** Ce qui se paie et quand, dans l'ordre. `kind` : deposit, balance, once, monthly, yearly. */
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

const LABELS = { deposit: 'Acompte', balance: 'Solde', once: 'Paiement unique' };
/** Accepté, il dit à la vente ce qui est dû et quand (`plan` de core.sales.update) */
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
/** Ce qui s'écrit dans un contrat, tel qu'on le garde. `lines` : une date sans montant à payer ne sert à rien. */
export function cleaned(form, lines) {
  const { onceCents, monthlyCents, yearlyCents } = totalsOf(lines);
  const months = text(form.commitmentMonths, 9);
  return {
    title: text(form.title, 200),
    startsOn: day(form.startsOn),
    commitmentMonths: months ? Number(months) : null,
    firstRecurringOn: monthlyCents + yearlyCents ? day(form.firstRecurringOn) : null,
    balanceOn: onceCents ? day(form.balanceOn) : null,
    // Trop longue, une clause se refuse (problemOf) plutôt que de se couper
    ...Object.fromEntries(CLAUSES.map((clause) => [clause, text(form[clause]) || null])),
    client: {
      name: text(form.client?.name, 200),
      address: text(form.client?.address, 500) || null,
      email: text(form.client?.email, 200) || null,
      siret: text(form.client?.siret, 40) || null,
    },
  };
}

/** Le premier champ qui empêche de l'enregistrer ; null : tout va bien */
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

/** Ce qu'on demande à l'IA pour une clause */
const SECTIONS = {
  services: 'Prestations et livrables du contrat',
  providerTerms: 'Conditions et obligations du prestataire',
  clientTerms: 'Conditions et obligations du client',
  endTerms: 'Fin du contrat, renouvellement et résiliation',
};
export const writingRequest = ({ clause, instructions, current, sold }) => ({
  system: [
    'Rédige uniquement la section demandée, pour un document commercial, dans la langue des consignes.',
    'Préserve les faits donnés, en particulier les quantités, délais et engagements.',
    'N’invente aucune obligation, clause juridique, pénalité, somme, date ou caractéristique.',
    'Si un détail manque, omets-le ou indique [à préciser] quand il est indispensable.',
    'Structure le texte avec des paragraphes courts, des titres ##, des listes - ou numérotées.',
    'Pour mettre en valeur un passage, utilise **gras** ou _italique_. Aucun HTML ni tableau.',
    `Le texte ne doit pas dépasser ${CLAUSE_MAX} caractères.`,
  ].join(' '),
  prompt: JSON.stringify({ section: SECTIONS[clause], instructions, current, context: sold }),
});
