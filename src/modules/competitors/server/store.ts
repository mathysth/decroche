/** Concurrents, leurs clients et les prix relevés chez eux */
import {
  type CompanyInfo,
  currentUserId,
  db,
  NotFoundError,
  nowIso,
  StatusError,
} from '../../../sdk/server.js';
import {
  priceRanges,
  type CompetitorClient,
  type CompetitorDetail,
  type CompetitorKind,
  type CompetitorSignal,
  type CompetitorPrice,
  type CompetitorSummary,
  type CompetitorTextField,
  type LeadCompetitorPrice,
  type PriceUnit,
} from '../shared/competitors.js';
import { isAnalyzing } from './running.js';

interface CompetitorRow extends Record<CompetitorTextField, string | null> {
  id: number;
  name: string;
  website: string | null;
  kind: CompetitorKind | null;
  updated_at: string;
  analyzed_at: string | null;
  analyzed_pages: string | null;
  analysis_error: string | null;
  signals: string | null;
  signals_web_failed: number;
  company_json: string | null;
}

/** `scope` : un commercial ne voit que ses prospects parmi les clients */
function scopeClause(scope: number | null): string {
  return scope === null ? '' : ' AND leads.assigned_user_id = ?';
}

interface PriceValue {
  amount: number;
  unit: PriceUnit;
  sourceUrl: string | null;
}

function allPrices(): (PriceValue & { competitor_id: number })[] {
  return db()
    .prepare('SELECT competitor_id, amount, unit, source_url AS sourceUrl FROM competitor_prices')
    .all() as unknown as (PriceValue & { competitor_id: number })[];
}

function summaryOf(
  row: CompetitorRow,
  clientCount: number,
  prices: readonly PriceValue[],
): CompetitorSummary {
  return {
    id: row.id,
    name: row.name,
    website: row.website,
    kind: row.kind,
    clientCount,
    priceCount: prices.length,
    ranges: priceRanges(prices.filter((price) => !price.sourceUrl)),
    publicRanges: priceRanges(prices.filter((price) => price.sourceUrl)),
    updatedAt: row.updated_at,
  };
}

export function listCompetitors(scope: number | null): CompetitorSummary[] {
  const rows = db()
    .prepare('SELECT * FROM competitors ORDER BY name COLLATE NOCASE')
    .all() as unknown as CompetitorRow[];
  const counts = new Map(
    (
      db()
        .prepare(
          `SELECT competitor_id AS id, COUNT(*) AS n FROM lead_competitors
           JOIN live_leads AS leads ON leads.id = lead_competitors.lead_id${scopeClause(scope)}
           GROUP BY competitor_id`,
        )
        .all(...(scope === null ? [] : [scope])) as { id: number; n: number }[]
    ).map((row) => [row.id, row.n]),
  );
  const prices = new Map<number, ReturnType<typeof allPrices>>();
  for (const price of allPrices())
    prices.set(price.competitor_id, [...(prices.get(price.competitor_id) ?? []), price]);
  return rows.map((row) => summaryOf(row, counts.get(row.id) ?? 0, prices.get(row.id) ?? []));
}

export function getCompetitorRow(id: number): CompetitorRow {
  const row = db().prepare('SELECT * FROM competitors WHERE id = ?').get(id) as unknown as
    CompetitorRow | undefined;
  if (!row) throw new NotFoundError('Concurrent introuvable');
  return row;
}

export function competitorDetail(id: number, scope: number | null): CompetitorDetail {
  const row = getCompetitorRow(id);
  const clients = db()
    .prepare(
      `SELECT id, name, website, city, status,
         (SELECT MAX(at) FROM call_logs WHERE call_logs.lead_id = leads.id) AS lastCallAt
       FROM live_leads AS leads JOIN lead_competitors ON lead_competitors.lead_id = leads.id
       WHERE competitor_id = ?${scopeClause(scope)} ORDER BY name COLLATE NOCASE`,
    )
    .all(id, ...(scope === null ? [] : [scope])) as unknown as CompetitorClient[];
  const prices = db()
    .prepare(
      `SELECT competitor_prices.id, amount, unit, plan,
         CASE WHEN competitor_prices.lead_id IS NOT NULL AND leads.id IS NULL THEN NULL ELSE competitor_prices.note END AS note,
         observed_at AS observedAt, source_url AS sourceUrl,
         leads.id AS leadId, leads.name AS leadName, users.name AS userName
       FROM competitor_prices
       LEFT JOIN live_leads AS leads ON leads.id = competitor_prices.lead_id${scopeClause(scope)}
       LEFT JOIN users ON users.id = competitor_prices.user_id
       WHERE competitor_prices.competitor_id = ? ORDER BY observed_at DESC, competitor_prices.id DESC`,
    )
    // Un commercial voit tous les prix (la fourchette), mais le nom et la note seulement pour ses propres prospects
    .all(...(scope === null ? [] : [scope]), id) as unknown as CompetitorPrice[];
  return {
    ...summaryOf(row, clients.length, prices),
    pricing: row.pricing,
    features: row.features,
    strengths: row.strengths,
    weaknesses: row.weaknesses,
    pitch: row.pitch,
    reasons: row.reasons,
    notes: row.notes,
    clients,
    prices,
    analysis: {
      running: isAnalyzing(id),
      at: row.analyzed_at,
      pages: row.analyzed_pages ? (JSON.parse(row.analyzed_pages) as string[]) : [],
      signals: row.signals ? (JSON.parse(row.signals) as CompetitorSignal[]) : [],
      webFailed: row.signals_web_failed === 1,
      error: row.analysis_error,
    },
    company: row.company_json ? (JSON.parse(row.company_json) as CompanyInfo) : null,
  };
}

function assertFreeName(name: string, except: number | null): void {
  const wanted = name.trim().toLowerCase();
  const rows = db().prepare('SELECT id, name FROM competitors').all() as {
    id: number;
    name: string;
  }[];
  const other = rows.find((row) => row.id !== except && row.name.trim().toLowerCase() === wanted);
  if (other) throw new StatusError(`Le concurrent « ${other.name} » existe déjà.`);
}

export function createCompetitor(input: {
  name: string;
  website: string | null;
  kind: CompetitorKind | null;
}): number {
  assertFreeName(input.name, null);
  const now = nowIso();
  const result = db()
    .prepare(
      'INSERT INTO competitors (name, website, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(input.name, input.website, input.kind, now, now);
  return Number(result.lastInsertRowid);
}

export function updateCompetitor(
  id: number,
  input: Partial<
    { name: string; website: string | null; kind: CompetitorKind | null } & Record<
      CompetitorTextField,
      string | null
    >
  >,
): void {
  getCompetitorRow(id);
  if (input.name !== undefined) assertFreeName(input.name, id);
  const fields = Object.entries(input).filter(([, value]) => value !== undefined) as [
    string,
    string | null,
  ][];
  fields.push(['updated_at', nowIso()]);
  db()
    .prepare(
      `UPDATE competitors SET ${fields.map(([name]) => `${name} = ?`).join(', ')} WHERE id = ?`,
    )
    .run(...fields.map(([, value]) => value), id);
}

/** Supprime la fiche et ses prix ; ses clients restent des prospects, sans ce concurrent */
export function deleteCompetitor(id: number): void {
  getCompetitorRow(id);
  db().prepare('DELETE FROM competitors WHERE id = ?').run(id);
}

export function touchCompetitor(id: number): void {
  db().prepare('UPDATE competitors SET updated_at = ? WHERE id = ?').run(nowIso(), id);
}

/** Table de liens et sa colonne : prospects et candidats partagent la même logique */
const LINKS = {
  lead: { table: 'lead_competitors', column: 'lead_id' },
  item: { table: 'discovery_item_competitors', column: 'item_id' },
} as const;

/** Ajoute et retire des concurrents d'un prospect ou d'un candidat, sans toucher aux autres */
export function changeCompetitors(
  target: keyof typeof LINKS,
  id: number,
  change: { add?: readonly number[]; remove?: readonly number[] },
): void {
  const { table, column } = LINKS[target];
  for (const competitorId of change.add ?? []) {
    getCompetitorRow(competitorId);
    db()
      .prepare(`INSERT OR IGNORE INTO ${table} (${column}, competitor_id) VALUES (?, ?)`)
      .run(id, competitorId);
  }
  for (const competitorId of change.remove ?? [])
    db()
      .prepare(`DELETE FROM ${table} WHERE ${column} = ? AND competitor_id = ?`)
      .run(id, competitorId);
}

export function addPrice(
  competitorId: number,
  input: {
    amount: number;
    unit: PriceUnit;
    plan: string | null;
    note: string | null;
    leadId: number | null;
    observedAt: string | null;
  },
): number {
  getCompetitorRow(competitorId);
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO competitor_prices (competitor_id, lead_id, amount, unit, plan, note, observed_at, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      competitorId,
      input.leadId,
      input.amount,
      input.unit,
      input.plan,
      input.note,
      input.observedAt ?? now,
      currentUserId(),
      now,
    );
  touchCompetitor(competitorId);
  return Number(result.lastInsertRowid);
}

/** Remplace les prix lus sur son site ; ceux notés pendant les appels ne changent pas */
export function replacePublicPrices(
  competitorId: number,
  prices: readonly {
    amount: number;
    unit: PriceUnit;
    plan: string | null;
    note: string | null;
    url: string;
  }[],
): void {
  db()
    .prepare('DELETE FROM competitor_prices WHERE competitor_id = ? AND source_url IS NOT NULL')
    .run(competitorId);
  const now = nowIso();
  const insert = db().prepare(
    `INSERT INTO competitor_prices (competitor_id, amount, unit, plan, note, observed_at, source_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  // Le plus récent s'affiche d'abord : on insère à l'envers pour garder l'ordre des formules
  for (const price of [...prices].reverse())
    insert.run(competitorId, price.amount, price.unit, price.plan, price.note, now, price.url, now);
  touchCompetitor(competitorId);
}

/** `scope` : un commercial ne supprime que les prix qu'il a notés */
export function deletePrice(competitorId: number, priceId: number, scope: number | null): void {
  const result = db()
    .prepare(
      `DELETE FROM competitor_prices WHERE id = ? AND competitor_id = ?${scope === null ? '' : ' AND user_id = ?'}`,
    )
    .run(priceId, competitorId, ...(scope === null ? [] : [scope]));
  if (!result.changes) throw new NotFoundError('Prix introuvable');
}

/** Entreprise du concurrent, ou null pour la retirer */
export function saveCompany(id: number, company: CompanyInfo | null): void {
  db()
    .prepare('UPDATE competitors SET company_json = ?, updated_at = ? WHERE id = ?')
    .run(company && JSON.stringify(company), nowIso(), id);
}

/** Fin d'une lecture du site par l'IA : pages lues et signaux, ou raison de l'échec */
export function saveAnalysis(
  id: number,
  result:
    { pages: string[]; signals: CompetitorSignal[]; webFailed: boolean } | { error: string | null },
): void {
  if ('error' in result)
    db().prepare('UPDATE competitors SET analysis_error = ? WHERE id = ?').run(result.error, id);
  else
    db()
      .prepare(
        'UPDATE competitors SET analyzed_at = ?, analyzed_pages = ?, signals = ?, signals_web_failed = ?, analysis_error = NULL WHERE id = ?',
      )
      .run(
        nowIso(),
        JSON.stringify(result.pages),
        JSON.stringify(result.signals),
        Number(result.webFailed),
        id,
      );
}

/** Prix notés pour un prospect chez ses concurrents actuels, le plus récent d'abord */
export function leadCompetitorPrices(leadId: number): LeadCompetitorPrice[] {
  return db()
    .prepare(
      `SELECT competitor_prices.id, competitor_prices.competitor_id AS competitorId, amount, unit, plan, note,
         observed_at AS observedAt
       FROM competitor_prices JOIN lead_competitors USING (lead_id, competitor_id)
       WHERE lead_id = ? ORDER BY observed_at DESC, competitor_prices.id DESC`,
    )
    .all(leadId) as unknown as LeadCompetitorPrice[];
}

/** Concurrents chez qui est ce client, de A à Z */
export function leadCompetitors(leadId: number): { id: number; name: string }[] {
  return db()
    .prepare(
      `SELECT competitors.id, competitors.name FROM lead_competitors
       JOIN competitors ON competitors.id = lead_competitors.competitor_id
       WHERE lead_competitors.lead_id = ? ORDER BY competitors.name COLLATE NOCASE`,
    )
    .all(leadId) as unknown as { id: number; name: string }[];
}

export const itemCompetitorIds = (itemId: number): number[] =>
  (
    db()
      .prepare('SELECT competitor_id AS id FROM discovery_item_competitors WHERE item_id = ?')
      .all(itemId) as { id: number }[]
  ).map(({ id }) => id);

/** Une fiche trouvée, et le client qu'elle est devenue */
export function assertItem(itemId: number): { leadId: number | null } {
  const row = db()
    .prepare('SELECT lead_id AS leadId FROM discovery_items WHERE id = ?')
    .get(itemId) as { leadId: number | null } | undefined;
  if (!row) throw new NotFoundError('Candidat introuvable');
  return row;
}
