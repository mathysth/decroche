/** Ce que les pages et server.js ont en commun : pas d'écran ici, pas de core */

/** « Autre » n'est pas une raison : il reste à comprendre pourquoi ils ont dit non */
export const OTHER = 'other';
/** Leur refus porte sur le moment, pas sur l'offre */
export const LATER = 'bad_timing';
export const LIMITS = { note: 4000, line: 300, label: 80, solution: 1000 };

export const oneLine = (text, max = LIMITS.line) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
/** Espaces, guillemets et majuscules ramenés à une forme unique */
export const comparable = (text) =>
  oneLine(text, Infinity)
    .replace(/[’‘`´]/g, "'")
    .replace(/[«»“”„]/g, '"')
    .toLowerCase();

/* ---- Lecture par l'IA --------------------------------------------------------------------------------------------------- */
/** Au-delà, le serveur s'est arrêté au milieu */
const LONGEST = 10 * 60_000;
export const isWorking = ({ startedAt }, now = Date.now()) =>
  !!startedAt && now - Date.parse(startedAt) < LONGEST;
/** L'IA ne l'a pas rangé, et personne ne l'a fait à sa place */
export const isToRead = (refusal) => !refusal.readAt && !refusal.edited && !isWorking(refusal);
/** Appels où il a dit non, avec une note que l'IA peut lire, et pas encore de refus : passés quand ce module était éteint */
export const callsToRead = (calls, refusals) => {
  const known = new Set(refusals.map(({ callId }) => callId));
  return calls.filter(({ id, note, aiMayRead }) => note?.trim() && aiMayRead && !known.has(id));
};

/* ---- Filtres, gardés dans l'adresse ------------------------------------------------------------------------------------- */
const DAY = 86_400_000;
/** En jours ; null : depuis toujours */
const PERIODS = { '30d': 30, '90d': 90, all: null };
const DEFAULT_PERIOD = '90d';
export const EVERYTHING = { period: 'all', activity: null, city: null, reasonId: null };

export function filtersOf({ period, activity, city, reason }) {
  const reasonId = Number(reason);
  return {
    period: period in PERIODS ? period : DEFAULT_PERIOD,
    activity: activity || null,
    city: city?.trim() || null,
    reasonId: Number.isInteger(reasonId) && reasonId > 0 ? reasonId : null,
  };
}
/** « ?period=30d&city=Lyon » : ce qui est réglé par défaut ne s'écrit pas */
export const queryOf = ({ period, activity, city, reasonId }) =>
  `?${Object.entries({
    period: period === DEFAULT_PERIOD ? null : period,
    activity,
    city,
    reason: reasonId,
  })
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')}`;
export const sameFilters = (a, b) => comparable(queryOf(a)) === comparable(queryOf(b));
export const isEverything = (filters) => sameFilters(filters, EVERYTHING);

const daysAgo = (days, now) => new Date(now - days * DAY).toISOString();
/** `rows` : des refus avec leur client */
export function matching(rows, { period, activity, city, reasonId }, now = Date.now()) {
  const days = PERIODS[period];
  const since = days && daysAgo(days, now);
  return rows.filter(
    ({ refusedAt, reasonIds, client }) =>
      (!since || refusedAt >= since) &&
      (!activity || client.activity === activity) &&
      (!city || comparable(client.city) === comparable(city)) &&
      (!reasonId || reasonIds.includes(reasonId)),
  );
}

/* ---- Raisons, comptées en clients ----------------------------------------------------------------------------------------- */
/** Un client qui l'a dit deux fois ne compte qu'une fois, avec sa dernière phrase : les plus récents d'abord */
export function onePerClient(rows) {
  const seen = new Set();
  return rows.filter(({ clientId }) => !seen.has(clientId) && seen.add(clientId));
}

/**
 * Les raisons, de la plus entendue à la moins entendue, et `vague` : ceux qui n'en ont pas donné. `trend` : les derniers jours
 * et autant de jours avant ; null quand rien ne permet de comparer.
 */
export function voicesOf(reasons, all, filters, now = Date.now()) {
  const rows = matching(all, filters, now);
  const days = PERIODS[filters.period] ?? PERIODS[DEFAULT_PERIOD];
  const around = matching(all, { ...filters, period: 'all' }, now);
  const between = (from, to) =>
    around.filter(({ refusedAt }) => refusedAt >= daysAgo(from, now) && refusedAt < to);
  const recent = between(days, '9999');
  const previous = between(2 * days, daysAgo(days, now));
  const voices = reasons
    .filter(({ slug }) => slug !== OTHER)
    .map((reason) => {
      const has = ({ reasonIds }) => reasonIds.includes(reason.id);
      const trend = {
        days,
        recent: recent.filter(has).length,
        before: previous.filter(has).length,
      };
      return {
        reason,
        rows: onePerClient(rows.filter(has)),
        trend: previous.length && (trend.recent || trend.before) ? trend : null,
      };
    })
    .sort((a, b) => b.rows.length - a.rows.length);
  const clear = new Set(voices.flatMap(({ rows: said }) => said.map(({ clientId }) => clientId)));
  const people = onePerClient(rows);
  return {
    voices,
    people: people.length,
    vague: people.filter(({ clientId }) => !clear.has(clientId)),
  };
}
/** Celle qui passe devant toutes les autres */
export function mainVoice([first, second]) {
  const count = first?.rows.length ?? 0;
  return count > 1 && count !== second?.rows.length ? first : null;
}

/** Ils ont dit non avant qu'on ait la réponse, et on peut encore leur écrire. `prospects` : les numéros de ceux-là. */
export function toRecontact(reason, rows, recontacts, prospects) {
  if (!reason.solutionAvailable) return [];
  const written = recontacts.filter(({ reasonId }) => reasonId === reason.id);
  return onePerClient(rows.filter(({ reasonIds }) => reasonIds.includes(reason.id)))
    .map((row) => ({ ...row, mails: written.filter(({ clientId }) => clientId === row.clientId) }))
    .filter(
      ({ clientId, refusedAt, mails }) =>
        prospects.has(clientId) &&
        (!reason.solutionAt || refusedAt < reason.solutionAt) &&
        !mails.some(({ sentAt }) => sentAt),
    )
    .map(({ mails, ...row }) => ({ ...row, draft: mails[0] ?? null }));
}
