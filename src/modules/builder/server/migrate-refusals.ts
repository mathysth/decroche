/**
 * Refus devient un module comme les autres (modules/refusals) : ses raisons, ses refus, ses synthèses et ses e-mails rejoignent
 * `builder_records`, et les consignes de ses trois étapes deviennent ses réglages. Une nouvelle installation y trouve les
 * raisons de départ. Les anciennes tables restent telles quelles, pour revenir en arrière.
 */
import type { DatabaseSync } from 'node:sqlite';

type Value = string | number | null;
type Row = Record<string, Value>;

const APP = 'refusals';
/** Étape de l'IA d'avant → réglage du module */
const INSTRUCTIONS = {
  refusal_reason: 'reading',
  refusal_synthesis: 'synthesis',
  recontact_email: 'recontact',
};
/** Un long réglage tient en 4000 caractères */
const SETTING_MAX = 4000;

export function refusalsToRecords(database: DatabaseSync): void {
  const all = (sql: string) => database.prepare(sql).all() as Row[];
  const now = new Date().toISOString();
  database
    .prepare(
      `INSERT INTO builder_apps (id, files, created_at, updated_at)
       VALUES (?, '{}', ?, ?) ON CONFLICT (id) DO NOTHING`,
    )
    .run(APP, now, now);
  const insert = database.prepare(
    `INSERT INTO builder_records (app_id, collection, lead_id, data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  /** Rend ancien numéro → nouveau */
  const move = (collection: string, rows: Row[], dataOf: (row: Row) => object) =>
    new Map(
      rows.map((row) => [
        Number(row.id),
        Number(
          insert.run(
            APP,
            collection,
            row.lead_id ?? null,
            JSON.stringify(dataOf(row)),
            row.created_at ?? now,
            row.updated_at ?? row.created_at ?? now,
          ).lastInsertRowid,
        ),
      ]),
    );
  const moved = (ids: Map<number, number>, id: unknown): number | null =>
    ids.get(Number(id)) ?? null;

  const reasons = move(
    'reasons',
    all('SELECT * FROM refusal_themes ORDER BY sort_order, id'),
    (row) => ({
      slug: row.slug,
      label: row.label,
      description: row.description,
      status: row.status === 'pending' ? 'proposed' : 'active',
      solutionText: row.solution_text,
      solutionAvailable: row.solution_available === 1,
      solutionAt: row.solution_at,
    }),
  );

  const filed = new Map<number, number[]>();
  for (const { reason_id: refusal, theme_id: theme } of all(
    'SELECT * FROM refusal_reason_themes ORDER BY theme_id',
  )) {
    const reason = moved(reasons, theme);
    if (reason) filed.set(Number(refusal), [...(filed.get(Number(refusal)) ?? []), reason]);
  }
  const refusals = move('refusals', all('SELECT * FROM refusal_reasons ORDER BY id'), (row) => ({
    source: row.source,
    callId: row.call_id,
    eventId: row.event_id,
    note: row.original_note,
    summary: row.summary,
    quote: row.quote,
    reasonIds: filed.get(Number(row.id)) ?? [],
    startedAt: null,
    // Pas encore lu, ou raté : il attend avec les autres sur la page
    readAt: row.ai_state === 'done' ? row.updated_at : null,
    failure: row.ai_state === 'error' ? row.ai_error : null,
    edited: row.edited_by_hand === 1,
    refusedAt: row.refused_at,
  }));

  move('syntheses', all('SELECT * FROM refusal_syntheses ORDER BY id'), (row) => {
    const filters = JSON.parse(String(row.filters_json)) as Row;
    const { objections, ...content } = JSON.parse(String(row.content_json)) as {
      objections: { reasonIds?: number[] }[];
    };
    return {
      filters: {
        period: filters.period,
        activity: filters.activity ?? null,
        city: filters.city ?? null,
        reasonId: moved(reasons, filters.themeId),
      },
      content: {
        ...content,
        objections: objections.map(({ reasonIds = [], ...objection }) => ({
          ...objection,
          refusalIds: reasonIds.flatMap((id) => moved(refusals, id) ?? []),
        })),
      },
      count: row.reason_count,
      madeAt: row.created_at,
      startedAt: null,
      failure: null,
    };
  });
  move('recontacts', all('SELECT * FROM refusal_recontacts ORDER BY id'), (row) => ({
    refusalId: moved(refusals, row.reason_id),
    reasonId: moved(reasons, row.theme_id),
    subject: row.subject,
    body: row.body,
    sentAt: row.sent_at,
  }));

  /* Consignes écrites par l'équipe */
  const stored = database.prepare('SELECT value FROM settings WHERE key = ?');
  const settings = Object.fromEntries(
    Object.entries(INSTRUCTIONS).flatMap(([step, key]) => {
      const row = stored.get(`aiInstructions.${step}`) as Row | undefined;
      if (!row) return [];
      const { extra, override } = JSON.parse(String(row.value)) as Row;
      const text = [override, extra].filter(Boolean).join('\n\n').slice(0, SETTING_MAX);
      return text ? [[key, text]] : [];
    }),
  );
  if (Object.keys(settings).length)
    database
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .run(`module.${APP}`, JSON.stringify(settings), now);

  /* Le menu et la page d'un client gardent chaque chose à sa place */
  database.exec(`
    UPDATE settings SET value = replace(value, '"sales.refusals"', '"m.refusals"')
      WHERE key = 'layout' OR key LIKE 'layout.user.%'`);
}
