/**
 * Concurrents devient un module comme les autres (modules/competitors) : ses fiches, ses prix et ses liens rejoignent
 * `builder_records`. Les anciennes tables restent telles quelles, pour revenir en arrière.
 */
import type { DatabaseSync } from 'node:sqlite';

type Row = Record<string, string | number | null>;

const APP = 'competitors';
const parsed = (text: unknown): unknown => (typeof text === 'string' ? JSON.parse(text) : null);

export function competitorsToRecords(database: DatabaseSync): void {
  const all = (sql: string) => database.prepare(sql).all() as Row[];
  const competitors = all('SELECT * FROM competitors ORDER BY id');
  /** Ancien numéro → nouveau */
  const ids = new Map<number, number>();
  if (competitors.length) {
    const now = new Date().toISOString();
    database
      .prepare(
        `INSERT INTO builder_apps (id, files, created_at, updated_at)
         VALUES (?, '{}', ?, ?) ON CONFLICT (id) DO NOTHING`,
      )
      .run(APP, now, now);
    const insert = database.prepare(
      `INSERT INTO builder_records (app_id, collection, lead_id, data, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const add = (
      collection: string,
      data: object,
      at: { leadId?: Row[string]; by?: Row[string]; created?: Row[string]; updated?: Row[string] },
    ) =>
      Number(
        insert.run(
          APP,
          collection,
          at.leadId ?? null,
          JSON.stringify(data),
          at.by ?? null,
          at.created ?? now,
          at.updated ?? at.created ?? now,
        ).lastInsertRowid,
      );

    for (const row of competitors)
      ids.set(
        Number(row.id),
        add(
          'competitors',
          {
            name: row.name,
            website: row.website,
            kind: row.kind,
            pricing: row.pricing,
            features: row.features,
            strengths: row.strengths,
            weaknesses: row.weaknesses,
            pitch: row.pitch,
            reasons: row.reasons,
            notes: row.notes,
            company: parsed(row.company_json),
            pages: parsed(row.analyzed_pages) ?? [],
            signals: parsed(row.signals) ?? [],
            webFailed: row.signals_web_failed === 1,
            readAt: row.analyzed_at,
            failure: row.analysis_error,
            reading: null,
          },
          { created: row.created_at, updated: row.updated_at },
        ),
      );
    for (const row of all('SELECT * FROM lead_competitors'))
      add('clients', { competitorId: ids.get(Number(row.competitor_id)) }, { leadId: row.lead_id });
    // Une fiche déjà gardée a passé ses concurrents à son client
    for (const row of all(
      `SELECT links.* FROM discovery_item_competitors links
       JOIN discovery_items ON discovery_items.id = links.item_id WHERE lead_id IS NULL`,
    ))
      add('found', { foundId: row.item_id, competitorId: ids.get(Number(row.competitor_id)) }, {});
    // Le prix est à toute l'équipe ; qui l'a dit et sa note, à ceux qui suivent ce client
    for (const row of all('SELECT * FROM competitor_prices ORDER BY id')) {
      const competitorId = ids.get(Number(row.competitor_id));
      const at = { by: row.user_id, created: row.created_at };
      const priceId = add(
        'prices',
        {
          competitorId,
          amount: row.amount,
          unit: row.unit,
          plan: row.plan,
          note: row.lead_id ? null : row.note,
          observedAt: row.observed_at,
          sourceUrl: row.source_url,
        },
        at,
      );
      if (row.lead_id)
        add('paid', { competitorId, priceId, note: row.note }, { ...at, leadId: row.lead_id });
    }
  }

  /* Listes enregistrées : le filtre « Déjà chez » retient le nom, plus le numéro */
  const FILTER = 'competitors:competitor';
  const nameOf = new Map(competitors.map(({ id, name }) => [id, String(name).slice(0, 80)]));
  const save = database.prepare('UPDATE lead_views SET filters_json = ? WHERE id = ?');
  for (const { id, filters_json: text } of all(
    'SELECT id, filters_json FROM lead_views WHERE json_valid(filters_json)',
  )) {
    const filters = JSON.parse(String(text)) as {
      competitors?: unknown[];
      modules?: Record<string, unknown[]>;
      excluded?: { modules?: Record<string, unknown[]> };
    };
    const before = JSON.stringify(filters);
    // D'avant les modules : un champ du noyau
    if (filters.competitors) {
      if (filters.competitors.length) (filters.modules ??= {})[FILTER] ??= filters.competitors;
      delete filters.competitors;
    }
    for (const modules of [filters.modules, filters.excluded?.modules])
      if (modules?.[FILTER])
        modules[FILTER] = modules[FILTER].flatMap((value) => nameOf.get(value as number) ?? []);
    const after = JSON.stringify(filters);
    if (after !== before) save.run(after, id!);
  }

  /* Le menu et la page d'un client gardent chaque chose à sa place */
  database.exec(`
    UPDATE settings SET value =
        replace(replace(value, '"sales.competitors"', '"m.competitors"'), '"competitors:linked"', '"builder:competitors"')
      WHERE key = 'layout' OR key LIKE 'layout.user.%'`);
}
