/**
 * Statistiques des appels : appels notés (call_logs) regroupés par jour civil à Paris et par personne.
 * Un appel annulé est supprimé de call_logs : il ne compte pas.
 */
import {
  STATS_TIME_ZONE,
  CALL_OUTCOMES,
  type CallOutcome,
  dayKey,
  db,
  NotFoundError,
} from '../../../sdk/server.js';
import {
  emptyCounts,
  type CallCounts,
  type CallStats,
  type CallStatsDay,
  type CallStatsPerson,
  type PersonCalls,
  type StatsPeriod,
} from '../shared/stats.js';

const PERIOD_DAYS: Record<Exclude<StatsPeriod, 'all'>, number> = { today: 1, '7d': 7, '30d': 30 };

/** Jour civil décalé de `delta` jours (calcul sur le calendrier, sans fuseau) */
function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + delta)).toISOString().slice(0, 10);
}

interface CallRow {
  at: string;
  outcome: string;
  leadId: number;
  userId: number | null;
  userName: string | null;
}

interface PersonCallRow extends CallRow {
  id: number;
  note: string | null;
  leadName: string | null;
  website: string | null;
  email: string | null;
  city: string | null;
  assignedUserId: number | null;
}

const toOutcome = (value: string): CallOutcome =>
  (CALL_OUTCOMES as readonly string[]).includes(value) ? (value as CallOutcome) : 'autre';

/** Compteurs d'un groupe d'appels */
function countCalls(rows: CallRow[]): CallCounts {
  const counts = emptyCounts();
  const leads = new Set<number>();
  for (const row of rows) {
    counts.total += 1;
    counts.byOutcome[toOutcome(row.outcome)] += 1;
    leads.add(row.leadId);
  }
  counts.leads = leads.size;
  return counts;
}

const personKey = (row: CallRow) => (row.userId === null ? 'none' : String(row.userId));

interface Filter {
  period: StatsPeriod;
  /** Condition de plus sur call_logs */
  where?: { sql: string; params: number[] };
  /** Colonnes et tables de plus */
  columns?: string;
  join?: string;
  now: Date;
}

/** Appels d'une période, du plus ancien au plus récent, avec leur jour à Paris */
function callsOf<T extends CallRow>({ period, where, columns = '', join = '', now }: Filter) {
  const today = dayKey(now, STATS_TIME_ZONE);
  // Marge d'un jour sur la borne en UTC : le tri fin se fait sur le jour civil à Paris
  const since =
    period === 'all'
      ? null
      : new Date(now.getTime() - (PERIOD_DAYS[period] + 1) * 86_400_000).toISOString();
  const conditions = [
    ...(since ? ['call_logs.at >= ?'] : []),
    ...(where ? [where.sql] : []),
    // Ceux d'un client supprimé ne comptent plus, comme une fois effacés pour de bon
    'call_logs.lead_id IN (SELECT id FROM live_leads)',
  ];
  const params = [...(since ? [since] : []), ...(where?.params ?? [])];
  const all = db()
    .prepare(
      `SELECT call_logs.at, call_logs.outcome, call_logs.lead_id AS leadId, call_logs.user_id AS userId,
              users.name AS userName ${columns}
       FROM call_logs LEFT JOIN users ON users.id = call_logs.user_id ${join}
       WHERE ${conditions.join(' AND ')}
       ORDER BY call_logs.at`,
    )
    .all(...params) as unknown as T[];

  const withDay = all.map((row) => ({ row, day: dayKey(new Date(row.at), STATS_TIME_ZONE) }));
  const from =
    period === 'all' ? (withDay[0]?.day ?? today) : shiftDay(today, -(PERIOD_DAYS[period] - 1));
  return { today, from, kept: withDay.filter(({ day }) => day >= from && day <= today) };
}

/**
 * Appels de la période. `scope` : compte commercial dont on ne garde que les appels (null : tout le monde).
 * `now` : pour les tests.
 */
export function callStats(period: StatsPeriod, scope: number | null, now = new Date()): CallStats {
  const { today, from, kept } = callsOf({
    period,
    now,
    ...(scope !== null && { where: { sql: 'call_logs.user_id = ?', params: [scope] } }),
  });
  const rows = kept.map((item) => item.row);

  const byDay = new Map<string, CallRow[]>();
  for (const item of kept) byDay.set(item.day, [...(byDay.get(item.day) ?? []), item.row]);

  const days: CallStatsDay[] = [];
  for (let day = today; day >= from; day = shiftDay(day, -1)) {
    const dayRows = byDay.get(day) ?? [];
    const byPerson: Record<string, number> = {};
    for (const row of dayRows) byPerson[personKey(row)] = (byPerson[personKey(row)] ?? 0) + 1;
    days.push({ day, counts: countCalls(dayRows), byPerson });
  }

  const byPerson = new Map<string, CallRow[]>();
  for (const row of rows)
    byPerson.set(personKey(row), [...(byPerson.get(personKey(row)) ?? []), row]);
  const people: CallStatsPerson[] = [...byPerson.entries()]
    .map(([key, personRows]) => ({
      key,
      name: personRows[0]?.userName ?? (key === 'none' ? 'Sans compte' : 'Compte supprimé'),
      counts: countCalls(personRows),
    }))
    .sort((a, b) => b.counts.total - a.counts.total || a.name.localeCompare(b.name));

  return { period, from, to: today, totals: countCalls(rows), days, people };
}

/**
 * Qui cette personne a appelé, jour par jour. `person` : son compte, ou null pour les appels notés avant les
 * comptes. Un commercial ne lit que les siens.
 */
export function personCalls(
  period: StatsPeriod,
  person: number | null,
  scope: number | null,
  now = new Date(),
): PersonCalls {
  if (scope !== null && person !== scope) throw new NotFoundError('Personne introuvable');
  const user =
    person === null
      ? { name: 'Sans compte' }
      : (db().prepare('SELECT name FROM users WHERE id = ?').get(person) as
          { name: string } | undefined);
  if (!user) throw new NotFoundError('Personne introuvable');

  const { kept } = callsOf<PersonCallRow>({
    period,
    now,
    where:
      person === null
        ? { sql: 'call_logs.user_id IS NULL', params: [] }
        : { sql: 'call_logs.user_id = ?', params: [person] },
    columns: `, call_logs.id, call_logs.note, leads.name AS leadName, leads.website, leads.email, leads.city,
              leads.assigned_user_id AS assignedUserId`,
    join: 'JOIN live_leads AS leads ON leads.id = call_logs.lead_id',
  });

  const days: PersonCalls['days'] = [];
  for (const { row, day } of [...kept].reverse()) {
    if (days.at(-1)?.day !== day) days.push({ day, calls: [] });
    days.at(-1)!.calls.push({
      id: row.id,
      at: row.at,
      outcome: toOutcome(row.outcome),
      note: row.note,
      lead: { id: row.leadId, name: row.leadName, website: row.website, email: row.email },
      city: row.city,
      canOpen: scope === null || row.assignedUserId === scope,
    });
  }
  return { period, name: user.name, counts: countCalls(kept.map(({ row }) => row)), days };
}
