/** Compter des appels : par jour, par personne, par issue. Les jours sont ceux de Paris, comme le core les donne. */

/** Ce que donne un appel, du meilleur au moins bon */
export const OUTCOMES = ['interesse', 'rappeler', 'pas_de_reponse', 'pas_interesse', 'autre'];
const outcomeOf = (outcome) => (OUTCOMES.includes(outcome) ? outcome : 'autre');

export const LENGTH = { today: 1, '7d': 7, '30d': 30, all: Infinity };
export const PERIODS = Object.keys(LENGTH);

/** « 2026-03-01 » décalé de `delta` jours */
export function shiftDay(day, delta) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + delta)).toISOString().slice(0, 10);
}

export function count(calls) {
  const byOutcome = Object.fromEntries(OUTCOMES.map((outcome) => [outcome, 0]));
  for (const { outcome } of calls) byOutcome[outcomeOf(outcome)] += 1;
  return {
    total: calls.length,
    byOutcome,
    /** Clients différents */
    clients: new Set(calls.map(({ clientId }) => clientId)).size,
  };
}

/** Premier jour de la période ; pour « tout », celui du premier appel */
export const startOf = (calls, period, today) =>
  period === 'all'
    ? calls.reduce((first, { day }) => (day < first ? day : first), today)
    : shiftDay(today, 1 - LENGTH[period]);
export const within = (calls, period, today) => {
  const from = startOf(calls, period, today);
  return calls.filter(({ day }) => day >= from && day <= today);
};

/** Les appels rangés par une clé, dans l'ordre où elle apparaît */
export function groupBy(calls, keyOf) {
  const groups = new Map();
  for (const call of calls) {
    const key = keyOf(call);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(call);
  }
  return groups;
}

/** « none » : un appel noté avant les comptes */
export const personOf = ({ userId }) => (userId === null ? 'none' : String(userId));

/** Chaque jour de la période, du plus récent au plus ancien, jours sans appel compris */
export function byDay(calls, from, today) {
  const groups = groupBy(calls, ({ day }) => day);
  const days = [];
  for (let day = today; day >= from; day = shiftDay(day, -1)) {
    const own = groups.get(day) ?? [];
    const byPerson = Object.fromEntries(
      [...groupBy(own, personOf)].map(([key, some]) => [key, some.length]),
    );
    days.push({ day, counts: count(own), byPerson });
  }
  return days;
}

/** Qui a appelé, de la personne la plus active à la moins active */
export const byPerson = (calls) =>
  [...groupBy(calls, personOf)]
    .map(([key, own]) => ({ key, name: own[0].by, counts: count(own) }))
    .sort((a, b) => b.counts.total - a.counts.total || (a.name ?? '').localeCompare(b.name ?? ''));

/**
 * Les appels de la même durée, juste avant ; null quand on n'appelait pas encore pendant toute cette durée, ou qu'il n'y en
 * a eu aucun.
 */
export function before(calls, period, today) {
  const days = LENGTH[period];
  if (days === Infinity) return null;
  const from = shiftDay(today, 1 - 2 * days);
  const to = shiftDay(today, -days);
  const total = calls.filter(({ day }) => day >= from && day <= to).length;
  return total && startOf(calls, 'all', today) <= from ? total : null;
}

const MANY = 60;
/** Du plus ancien au plus récent. Sur une longue période, seulement les jours où quelqu'un a appelé. */
export const chartDays = (days) =>
  (days.length > MANY ? days.filter(({ counts }) => counts.total) : [...days]).reverse();
