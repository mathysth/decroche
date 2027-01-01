/** What the pages and server.js share: no screen here, no core */

/** “Other” is not a reason: we still have to understand why they said no */
export const OTHER = 'other';
/** Their refusal is about timing, not about the offer */
export const LATER = 'bad_timing';
export const LIMITS = { note: 4000, line: 300, label: 80, solution: 1000 };

export const oneLine = (text, max = LIMITS.line) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
/** Spaces, quotes and capitals brought to a single form */
export const comparable = (text) =>
  oneLine(text, Infinity)
    .replace(/[’‘`´]/g, "'")
    .replace(/[«»“”„]/g, '"')
    .toLowerCase();

/* ---- Reading by the AI ------------------------------------------------------------------------------------------- */
/** Beyond this, the server stopped in the middle */
const LONGEST = 10 * 60_000;
export const isWorking = ({ startedAt }, now = Date.now()) =>
  !!startedAt && now - Date.parse(startedAt) < LONGEST;
/** The AI did not sort it, and nobody did it instead */
export const isToRead = (refusal) => !refusal.readAt && !refusal.edited && !isWorking(refusal);
/** Calls where they said no, with a note the AI can read, and no refusal yet: made while this module was off */
export const callsToRead = (calls, refusals) => {
  const known = new Set(refusals.map(({ callId }) => callId));
  return calls.filter(({ id, note, aiMayRead }) => note?.trim() && aiMayRead && !known.has(id));
};

/* ---- Filters, kept in the address -------------------------------------------------------------------------------- */
const DAY = 86_400_000;
/** In days; null: since the start */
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
/** “?period=30d&city=Lyon”: what is set by default is not written */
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
/** `rows`: refusals with their client */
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

/* ---- Reasons, counted in clients --------------------------------------------------------------------------------- */
/** A client who said it twice only counts once, with their last sentence: newest first */
export function onePerClient(rows) {
  const seen = new Set();
  return rows.filter(({ clientId }) => !seen.has(clientId) && seen.add(clientId));
}

/**
 * The reasons, from the most heard to the least heard, and `vague`: the ones who gave none. `trend`: the last days
 * and as many days before; null when nothing allows comparing.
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
/** The one that goes ahead of all the others */
export function mainVoice([first, second]) {
  const count = first?.rows.length ?? 0;
  return count > 1 && count !== second?.rows.length ? first : null;
}

/** They said no before we had the answer, and we can still write to them. `prospects`: the numbers of those. */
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
