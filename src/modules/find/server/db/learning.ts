/**
 * Accès aux écarts expliqués (reject_feedback) et aux consignes apprises (learned_rules).
 */
import { db, NotFoundError, nowIso, readSetting, writeSetting } from '../../../../sdk/server.js';
import type {
  LearnedRule,
  LearnedRuleSnapshot,
  RejectCandidateSnapshot,
  RejectFeedback,
  RejectReasonCode,
  RuleProposal,
} from '../../shared/types.js';

interface FeedbackRow {
  id: number;
  item_id: number | null;
  search_id: number | null;
  search_prompt: string;
  reason: RejectReasonCode | null;
  note: string | null;
  candidate_json: string;
  withdrawn_at: string | null;
  processed_at: string | null;
  created_at: string;
}

interface RuleRow {
  id: number;
  text: string;
  enabled: number;
  origin: 'ai' | 'manual';
  feedback_ids_json: string;
  created_at: string;
  updated_at: string;
}

function toFeedback(row: FeedbackRow): RejectFeedback {
  return {
    id: row.id,
    itemId: row.item_id,
    searchId: row.search_id,
    searchPrompt: row.search_prompt,
    code: row.reason,
    note: row.note,
    candidate: JSON.parse(row.candidate_json) as RejectCandidateSnapshot,
    createdAt: row.created_at,
    withdrawnAt: row.withdrawn_at,
    processedAt: row.processed_at,
  };
}

function toRule(row: RuleRow): LearnedRule {
  return {
    id: row.id,
    text: row.text,
    enabled: row.enabled === 1,
    origin: row.origin,
    feedbackIds: JSON.parse(row.feedback_ids_json || '[]') as number[],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// --- Écarts -----------------------------------------------------------------------------------------------------------

export function insertFeedback(input: {
  itemId: number;
  searchId: number;
  searchPrompt: string;
  code: RejectReasonCode | null;
  note: string | null;
  candidate: RejectCandidateSnapshot;
}): number {
  const result = db()
    .prepare(
      `INSERT INTO reject_feedback (item_id, search_id, search_prompt, reason, note, candidate_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.itemId,
      input.searchId,
      input.searchPrompt,
      input.code,
      input.note,
      JSON.stringify(input.candidate),
      nowIso(),
    );
  return Number(result.lastInsertRowid);
}

/** Candidat remis à valider ou gardé : ses écarts encore valables ne comptent plus */
export function withdrawFeedback(itemId: number): void {
  db()
    .prepare(
      'UPDATE reject_feedback SET withdrawn_at = ? WHERE item_id = ? AND withdrawn_at IS NULL',
    )
    .run(nowIso(), itemId);
}

/** Historique, du plus récent au plus ancien */
export function listFeedback(limit = 500): RejectFeedback[] {
  const rows = db()
    .prepare('SELECT * FROM reject_feedback ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(limit) as unknown as FeedbackRow[];
  return rows.map(toFeedback);
}

/** Écarts expliqués, pas encore envoyés à l'IA ni retirés, du plus récent au plus ancien */
export function unprocessedFeedback(limit: number): RejectFeedback[] {
  const rows = db()
    .prepare(
      `SELECT * FROM reject_feedback WHERE reason IS NOT NULL AND withdrawn_at IS NULL AND processed_at IS NULL
       ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(limit) as unknown as FeedbackRow[];
  return rows.map(toFeedback);
}

export function unprocessedCount(): number {
  const row = db()
    .prepare(
      'SELECT COUNT(*) AS n FROM reject_feedback WHERE reason IS NOT NULL AND withdrawn_at IS NULL AND processed_at IS NULL',
    )
    .get() as { n: number };
  return row.n;
}

export function markFeedbackProcessed(ids: readonly number[]): void {
  if (ids.length === 0) return;
  db()
    .prepare(
      `UPDATE reject_feedback SET processed_at = ? WHERE processed_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`,
    )
    .run(nowIso(), ...ids);
}

// --- Consignes --------------------------------------------------------------------------------------------------------

export function listRules(): LearnedRule[] {
  const rows = db()
    .prepare('SELECT * FROM learned_rules ORDER BY id ASC')
    .all() as unknown as RuleRow[];
  return rows.map(toRule);
}

export function getRule(id: number): LearnedRule {
  const row = db().prepare('SELECT * FROM learned_rules WHERE id = ?').get(id) as
    RuleRow | undefined;
  if (!row) throw new NotFoundError('Consigne introuvable');
  return toRule(row);
}

/** Consignes actives, telles qu'elles sont injectées dans les prompts */
export function activeRules(): LearnedRuleSnapshot[] {
  return listRules()
    .filter((rule) => rule.enabled)
    .map((rule) => ({ id: rule.id, text: rule.text }));
}

export function insertRule(input: {
  text: string;
  origin: 'ai' | 'manual';
  feedbackIds: readonly number[];
}): number {
  const now = nowIso();
  const result = db()
    .prepare(
      'INSERT INTO learned_rules (text, enabled, origin, feedback_ids_json, created_at, updated_at) VALUES (?, 1, ?, ?, ?, ?)',
    )
    .run(input.text, input.origin, JSON.stringify([...input.feedbackIds]), now, now);
  return Number(result.lastInsertRowid);
}

export function updateRule(
  id: number,
  fields: Partial<{ text: string; enabled: boolean; feedbackIds: readonly number[] }>,
): void {
  getRule(id);
  const entries: [string, string | number][] = [];
  if (fields.text !== undefined) entries.push(['text', fields.text]);
  if (fields.enabled !== undefined) entries.push(['enabled', fields.enabled ? 1 : 0]);
  if (fields.feedbackIds !== undefined)
    entries.push(['feedback_ids_json', JSON.stringify([...fields.feedbackIds])]);
  entries.push(['updated_at', nowIso()]);
  db()
    .prepare(
      `UPDATE learned_rules SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`,
    )
    .run(...entries.map(([, value]) => value), id);
}

export function deleteRule(id: number): void {
  getRule(id);
  db().prepare('DELETE FROM learned_rules WHERE id = ?').run(id);
}

// --- Réglages de la page (table settings) -----------------------------------------------------------------------------

const PROPOSAL_KEY = 'learning.proposal';
const DISMISSED_KEY = 'learning.suggestionDismissedAt';

/** Dernière proposition de l'IA, gardée tant qu'elle n'est ni acceptée ni abandonnée (elle a été payée) */
export function storedProposal(): RuleProposal | null {
  const raw = readSetting(PROPOSAL_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RuleProposal;
  } catch {
    return null;
  }
}

export function saveProposal(proposal: RuleProposal | null): void {
  writeSetting(PROPOSAL_KEY, proposal ? JSON.stringify(proposal) : null);
}

/** Palier de la suggestion masqué (0 : aucun) */
export function suggestionDismissedAt(): number {
  return Number(readSetting(DISMISSED_KEY) ?? 0) || 0;
}

export function setSuggestionDismissedAt(value: number): void {
  writeSetting(DISMISSED_KEY, value > 0 ? String(value) : null);
}
