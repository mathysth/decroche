/**
 * Raisons de refus, thèmes, synthèses et messages de recontact. Lecture et écriture SQLite seulement ; la
 * logique est dans services/refusals.
 */
import {
  type AiProvider,
  db,
  type LeadRecord,
  NotFoundError,
  nowIso,
  type TextLanguage,
  transaction,
} from '../../../sdk/server.js';
import type {
  RefusalAiState,
  RefusalFilters,
  RefusalReason,
  RefusalSource,
  RefusalSynthesis,
  RefusalSynthesisContent,
  RefusalTheme,
  RefusalThemeStatus,
} from '../shared/refusals.js';

// --- Thèmes -----------------------------------------------------------------------------------------------------------

interface ThemeRow {
  id: number;
  slug: string;
  label: string;
  description: string;
  status: RefusalThemeStatus;
  solution_available: number;
  solution_text: string | null;
  solution_at: string | null;
  created_at: string;
}

function toTheme(row: ThemeRow): RefusalTheme {
  return {
    id: row.id,
    slug: row.slug,
    label: row.label,
    description: row.description,
    status: row.status,
    solutionAvailable: row.solution_available === 1,
    solutionText: row.solution_text,
    solutionAt: row.solution_at,
    createdAt: row.created_at,
  };
}

/** Thèmes actifs dans l'ordre d'affichage, puis ceux proposés par l'IA */
export function listThemes(): RefusalTheme[] {
  const rows = db()
    .prepare(
      `SELECT * FROM refusal_themes
        ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, sort_order, label COLLATE NOCASE`,
    )
    .all() as unknown as ThemeRow[];
  return rows.map(toTheme);
}

export function getTheme(id: number): RefusalTheme {
  const row = db().prepare('SELECT * FROM refusal_themes WHERE id = ?').get(id) as
    ThemeRow | undefined;
  if (!row) throw new NotFoundError('Raison introuvable');
  return toTheme(row);
}

export function slugTaken(slug: string): boolean {
  return !!db().prepare('SELECT 1 FROM refusal_themes WHERE slug = ?').get(slug);
}

export function insertTheme(input: {
  slug: string;
  label: string;
  description: string;
  status: RefusalThemeStatus;
}): number {
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO refusal_themes (slug, label, description, status, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM refusal_themes WHERE slug <> 'other'), ?, ?)`,
    )
    .run(input.slug, input.label, input.description, input.status, now, now);
  return Number(result.lastInsertRowid);
}

export function updateTheme(
  id: number,
  fields: {
    label?: string;
    description?: string;
    status?: RefusalThemeStatus;
    solutionAvailable?: boolean;
    solutionText?: string | null;
    solutionAt?: string | null;
  },
): void {
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  const add = (column: string, value: string | number | null) => {
    sets.push(`${column} = ?`);
    values.push(value);
  };
  if (fields.label !== undefined) add('label', fields.label);
  if (fields.description !== undefined) add('description', fields.description);
  if (fields.status !== undefined) add('status', fields.status);
  if (fields.solutionAvailable !== undefined)
    add('solution_available', fields.solutionAvailable ? 1 : 0);
  if (fields.solutionText !== undefined) add('solution_text', fields.solutionText);
  if (fields.solutionAt !== undefined) add('solution_at', fields.solutionAt);
  if (sets.length === 0) return;
  add('updated_at', nowIso());
  db()
    .prepare(`UPDATE refusal_themes SET ${sets.join(', ')} WHERE id = ?`)
    .run(...values, id);
}

/** Fusionne un thème dans un autre : ses raisons passent à l'autre thème, puis il disparaît */
export function mergeTheme(fromId: number, intoId: number): void {
  transaction(() => {
    db()
      .prepare(
        `INSERT OR IGNORE INTO refusal_reason_themes (reason_id, theme_id)
          SELECT reason_id, ? FROM refusal_reason_themes WHERE theme_id = ?`,
      )
      .run(intoId, fromId);
    db()
      .prepare('UPDATE refusal_recontacts SET theme_id = ? WHERE theme_id = ?')
      .run(intoId, fromId);
    db().prepare('DELETE FROM refusal_themes WHERE id = ?').run(fromId);
  });
}

// --- Raisons ----------------------------------------------------------------------------------------------------------

interface ReasonRow {
  id: number;
  lead_id: number;
  source: RefusalSource;
  call_id: number | null;
  event_id: number | null;
  original_note: string;
  summary: string | null;
  quote: string | null;
  ai_state: RefusalAiState;
  ai_error: string | null;
  ai_cost_usd: number;
  edited_by_hand: number;
  refused_at: string;
  created_at: string;
  updated_at: string;
  theme_ids: string | null;
}

const REASON_SELECT = `SELECT refusal_reasons.*,
  (SELECT group_concat(theme_id) FROM refusal_reason_themes WHERE reason_id = refusal_reasons.id) AS theme_ids
  FROM refusal_reasons`;

function toReason(row: ReasonRow): RefusalReason {
  return {
    id: row.id,
    leadId: row.lead_id,
    source: row.source,
    callId: row.call_id,
    eventId: row.event_id,
    originalNote: row.original_note,
    summary: row.summary,
    quote: row.quote,
    themeIds: row.theme_ids ? row.theme_ids.split(',').map(Number) : [],
    aiState: row.ai_state,
    aiError: row.ai_error,
    aiCostUsd: row.ai_cost_usd,
    editedByHand: row.edited_by_hand === 1,
    refusedAt: row.refused_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function insertReason(input: {
  leadId: number;
  source: RefusalSource;
  callId: number | null;
  eventId: number | null;
  note: string;
  refusedAt: string;
}): number {
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO refusal_reasons (lead_id, source, call_id, event_id, original_note, ai_state, refused_at,
        created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    )
    .run(
      input.leadId,
      input.source,
      input.callId,
      input.eventId,
      input.note,
      input.refusedAt,
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export function findReason(id: number): RefusalReason | null {
  const row = db().prepare(`${REASON_SELECT} WHERE id = ?`).get(id) as ReasonRow | undefined;
  return row ? toReason(row) : null;
}

export function getReason(id: number): RefusalReason {
  const reason = findReason(id);
  if (!reason) throw new NotFoundError('Refus introuvable');
  return reason;
}

export function reasonsForLead(leadId: number): RefusalReason[] {
  const rows = db()
    .prepare(`${REASON_SELECT} WHERE lead_id = ? ORDER BY refused_at DESC, id DESC`)
    .all(leadId) as unknown as ReasonRow[];
  return rows.map(toReason);
}

export function setReasonState(
  id: number,
  state: RefusalAiState,
  error: string | null = null,
): void {
  db()
    .prepare('UPDATE refusal_reasons SET ai_state = ?, ai_error = ?, updated_at = ? WHERE id = ?')
    .run(state, error, nowIso(), id);
}

function replaceThemes(reasonId: number, themeIds: readonly number[]): void {
  db().prepare('DELETE FROM refusal_reason_themes WHERE reason_id = ?').run(reasonId);
  const insert = db().prepare(
    'INSERT OR IGNORE INTO refusal_reason_themes (reason_id, theme_id) VALUES (?, ?)',
  );
  for (const themeId of themeIds) insert.run(reasonId, themeId);
}

/** Résultat de l'IA : remplace la phrase, la citation et les thèmes ; la retouche à la main est effacée */
export function saveAiResult(
  id: number,
  result: { summary: string; quote: string | null; themeIds: number[]; costUsd: number },
): void {
  transaction(() => {
    db()
      .prepare(
        `UPDATE refusal_reasons SET summary = ?, quote = ?, ai_state = 'done', ai_error = NULL,
          ai_cost_usd = ai_cost_usd + ?, edited_by_hand = 0, updated_at = ? WHERE id = ?`,
      )
      .run(result.summary, result.quote, result.costUsd, nowIso(), id);
    replaceThemes(id, result.themeIds);
  });
}

/** Coût d'un appel qui a échoué après la réponse (refus, réponse illisible) : il compte quand même */
export function addReasonCost(id: number, usd: number): void {
  db()
    .prepare('UPDATE refusal_reasons SET ai_cost_usd = ai_cost_usd + ? WHERE id = ?')
    .run(usd, id);
}

/** Retouche à la main : marquée, pour que l'IA ne l'écrase pas sans qu'on le demande */
export function editReason(
  id: number,
  fields: { summary?: string | null; quote?: string | null; themeIds?: number[] },
): void {
  transaction(() => {
    const sets = ['edited_by_hand = 1', 'updated_at = ?'];
    const values: (string | null)[] = [nowIso()];
    if (fields.summary !== undefined) {
      sets.push('summary = ?');
      values.push(fields.summary);
    }
    if (fields.quote !== undefined) {
      sets.push('quote = ?');
      values.push(fields.quote);
    }
    // Une raison retouchée à la main n'attend plus l'IA
    sets.push(
      `ai_state = CASE WHEN ai_state IN ('pending', 'error') THEN 'done' ELSE ai_state END`,
    );
    db()
      .prepare(`UPDATE refusal_reasons SET ${sets.join(', ')} WHERE id = ?`)
      .run(...values, id);
    if (fields.themeIds !== undefined) replaceThemes(id, fields.themeIds);
  });
}

/** Clients dont on n'a aucune raison de refus, avec leur statut : le tri selon son rôle se fait dans refusals.ts */
export const leadsWithoutReason = (): { id: number; status: string }[] =>
  db()
    .prepare(
      `SELECT id, status FROM live_leads
        WHERE NOT EXISTS (SELECT 1 FROM refusal_reasons WHERE lead_id = live_leads.id)
        ORDER BY updated_at DESC`,
    )
    .all() as { id: number; status: string }[];

export function deleteReason(id: number): void {
  db().prepare('DELETE FROM refusal_reasons WHERE id = ?').run(id);
}

/** Raisons à reprendre au démarrage : celles qui tournaient quand le serveur s'est arrêté */
export function markInterruptedReasons(): void {
  db()
    .prepare(
      `UPDATE refusal_reasons SET ai_state = 'error',
        ai_error = 'Interrompu par l’arrêt du serveur : relance l’analyse.', updated_at = ?
        WHERE ai_state IN ('pending', 'running')`,
    )
    .run(nowIso());
}

/** Raison avec ce qu'il faut du prospect pour la page « Refus » et les prompts */
export interface ReasonWithLead extends RefusalReason {
  leadName: string | null;
  leadCity: string | null;
  leadStatus: string;
  leadEmail: string | null;
  recordJson: string | null;
}

export function reasonsWithLeads(where = '', params: (string | number)[] = []): ReasonWithLead[] {
  const rows = db()
    .prepare(
      `SELECT r.*, (SELECT group_concat(theme_id) FROM refusal_reason_themes WHERE reason_id = r.id) AS theme_ids,
        leads.name AS lead_name, leads.city AS lead_city, leads.status AS lead_status, leads.email AS lead_email,
        leads.record_json AS record_json
        FROM refusal_reasons r JOIN live_leads AS leads ON leads.id = r.lead_id ${where}
        ORDER BY r.refused_at DESC, r.id DESC`,
    )
    .all(...params) as unknown as (ReasonRow & {
    lead_name: string | null;
    lead_city: string | null;
    lead_status: string;
    lead_email: string | null;
    record_json: string | null;
  })[];
  return rows.map((row) => ({
    ...toReason(row),
    leadName: row.lead_name,
    leadCity: row.lead_city,
    leadStatus: row.lead_status,
    leadEmail: row.lead_email,
    recordJson: row.record_json,
  }));
}

/** Nom, ville et type d'un prospect d'après sa ligne et sa fiche */
export function leadFacts(input: {
  leadName: string | null;
  leadCity: string | null;
  recordJson: string | null;
}): {
  name: string | null;
  city: string | null;
  activity: string | null;
  record: LeadRecord | null;
} {
  let record: LeadRecord | null = null;
  try {
    record = input.recordJson ? (JSON.parse(input.recordJson) as LeadRecord) : null;
  } catch {
    record = null;
  }
  return {
    name: input.leadName ?? record?.name ?? null,
    city: input.leadCity ?? record?.city ?? null,
    activity: record?.activity ?? null,
    record,
  };
}

/** Appels « Pas intéressé » avec une note et sans raison enregistrée (analyse des refus existants) */
export function unlinkedRefusedCalls(): { id: number; leadId: number; at: string; note: string }[] {
  return db()
    .prepare(
      `SELECT c.id, c.lead_id AS leadId, c.at, c.note FROM call_logs c
        WHERE c.lead_id IN (SELECT id FROM live_leads) AND c.outcome = 'pas_interesse' AND c.include_in_ai = 1 AND TRIM(COALESCE(c.note, '')) <> ''
          AND NOT EXISTS (SELECT 1 FROM refusal_reasons r WHERE r.call_id = c.id)
        ORDER BY c.at`,
    )
    .all() as unknown as { id: number; leadId: number; at: string; note: string }[];
}

/** Raisons dont la reformulation a échoué ou n'a jamais abouti, sans retouche à la main */
export function reasonsToRetry(): RefusalReason[] {
  const rows = db()
    .prepare(
      `${REASON_SELECT} WHERE ai_state = 'error' AND summary IS NULL AND edited_by_hand = 0
         AND lead_id IN (SELECT id FROM live_leads) ORDER BY refused_at`,
    )
    .all() as unknown as ReasonRow[];
  return rows.map(toReason);
}

// --- Synthèses --------------------------------------------------------------------------------------------------------

interface SynthesisRow {
  id: number;
  filter_key: string;
  filters_json: string;
  reason_count: number;
  content_json: string;
  cost_usd: number;
  provider: AiProvider;
  model: string;
  created_at: string;
}

function toSynthesis(row: SynthesisRow): RefusalSynthesis {
  return {
    id: row.id,
    filterKey: row.filter_key,
    filters: JSON.parse(row.filters_json) as RefusalFilters,
    reasonCount: row.reason_count,
    content: JSON.parse(row.content_json) as RefusalSynthesisContent,
    costUsd: row.cost_usd,
    provider: row.provider,
    model: row.model,
    createdAt: row.created_at,
  };
}

export function insertSynthesis(input: Omit<RefusalSynthesis, 'id' | 'createdAt'>): number {
  const result = db()
    .prepare(
      `INSERT INTO refusal_syntheses (filter_key, filters_json, reason_count, content_json, cost_usd, provider, model,
        created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.filterKey,
      JSON.stringify(input.filters),
      input.reasonCount,
      JSON.stringify(input.content),
      input.costUsd,
      input.provider,
      input.model,
      nowIso(),
    );
  return Number(result.lastInsertRowid);
}

export function latestSynthesis(filterKey?: string): RefusalSynthesis | null {
  const row = (
    filterKey === undefined
      ? db()
          .prepare('SELECT * FROM refusal_syntheses ORDER BY created_at DESC, id DESC LIMIT 1')
          .get()
      : db()
          .prepare(
            'SELECT * FROM refusal_syntheses WHERE filter_key = ? ORDER BY created_at DESC, id DESC LIMIT 1',
          )
          .get(filterKey)
  ) as SynthesisRow | undefined;
  return row ? toSynthesis(row) : null;
}

// --- Recontacts -------------------------------------------------------------------------------------------------------

export interface RecontactRow {
  id: number;
  lead_id: number;
  reason_id: number;
  theme_id: number;
  subject: string;
  body: string;
  language: TextLanguage;
  cost_usd: number;
  created_at: string;
  sent_at: string | null;
}

export function insertRecontact(input: {
  leadId: number;
  reasonId: number;
  themeId: number;
  subject: string;
  body: string;
  language: TextLanguage;
  costUsd: number;
}): number {
  // Un seul brouillon par prospect et par thème : le nouveau remplace l'ancien
  return transaction(() => {
    db()
      .prepare(
        'DELETE FROM refusal_recontacts WHERE lead_id = ? AND theme_id = ? AND sent_at IS NULL',
      )
      .run(input.leadId, input.themeId);
    const result = db()
      .prepare(
        `INSERT INTO refusal_recontacts (lead_id, reason_id, theme_id, subject, body, language, cost_usd, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.leadId,
        input.reasonId,
        input.themeId,
        input.subject,
        input.body,
        input.language,
        input.costUsd,
        nowIso(),
      );
    return Number(result.lastInsertRowid);
  });
}

export function getRecontact(id: number): RecontactRow {
  const row = db().prepare('SELECT * FROM refusal_recontacts WHERE id = ?').get(id) as
    RecontactRow | undefined;
  if (!row) throw new NotFoundError('Message de recontact introuvable');
  return row;
}

export function updateRecontactText(id: number, subject: string, body: string): void {
  db()
    .prepare('UPDATE refusal_recontacts SET subject = ?, body = ? WHERE id = ?')
    .run(subject, body, id);
}

export function markRecontactSent(id: number): void {
  db().prepare('UPDATE refusal_recontacts SET sent_at = ? WHERE id = ?').run(nowIso(), id);
}

/** Brouillons pas envoyés et prospects déjà recontactés, par thème */
export function recontactsForTheme(themeId: number): RecontactRow[] {
  return db()
    .prepare('SELECT * FROM refusal_recontacts WHERE theme_id = ? ORDER BY created_at DESC')
    .all(themeId) as unknown as RecontactRow[];
}
