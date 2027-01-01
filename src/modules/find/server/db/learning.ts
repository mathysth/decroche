/** Access to explained rejections (reject_feedback) and learned instructions (learned_rules). */
import { and, asc, count, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';

import { db, NotFoundError, nowIso, readSetting, writeSetting } from '../../../../sdk/server.js';
import type {
  LearnedRule,
  LearnedRuleSnapshot,
  RejectCandidateSnapshot,
  RejectFeedback,
  RejectReasonCode,
  RuleProposal,
} from '../../shared/types.js';
import { learnedRules, rejectFeedback } from '../schema.js';

type FeedbackRow = typeof rejectFeedback.$inferSelect;
type RuleRow = typeof learnedRules.$inferSelect;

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

// --- Rejections
// -----------------------------------------------------------------------------------------------------------

export function insertFeedback(input: {
  itemId: number;
  searchId: number;
  searchPrompt: string;
  code: RejectReasonCode | null;
  note: string | null;
  candidate: RejectCandidateSnapshot;
}): number {
  return db()
    .insert(rejectFeedback)
    .values({
      item_id: input.itemId,
      search_id: input.searchId,
      search_prompt: input.searchPrompt,
      reason: input.code,
      note: input.note,
      candidate_json: JSON.stringify(input.candidate),
      created_at: nowIso(),
    })
    .returning({ id: rejectFeedback.id })
    .get().id;
}

/** Candidate put back for validation or kept: its still valid rejections no longer count */
export function withdrawFeedback(itemId: number): void {
  db()
    .update(rejectFeedback)
    .set({ withdrawn_at: nowIso() })
    .where(and(eq(rejectFeedback.item_id, itemId), isNull(rejectFeedback.withdrawn_at)))
    .run();
}

/** History, from newest to oldest */
export function listFeedback(limit = 500): RejectFeedback[] {
  const rows = db()
    .select()
    .from(rejectFeedback)
    .orderBy(desc(rejectFeedback.created_at), desc(rejectFeedback.id))
    .limit(limit)
    .all();
  return rows.map(toFeedback);
}

/** Explained, neither removed nor sent to the AI */
const isUnprocessed = and(
  isNotNull(rejectFeedback.reason),
  isNull(rejectFeedback.withdrawn_at),
  isNull(rejectFeedback.processed_at),
);

/** Explained rejections, not yet sent to the AI or removed, from newest to oldest */
export function unprocessedFeedback(limit: number): RejectFeedback[] {
  const rows = db()
    .select()
    .from(rejectFeedback)
    .where(isUnprocessed)
    .orderBy(desc(rejectFeedback.created_at), desc(rejectFeedback.id))
    .limit(limit)
    .all();
  return rows.map(toFeedback);
}

export function unprocessedCount(): number {
  const row = db().select({ n: count() }).from(rejectFeedback).where(isUnprocessed).get();
  return row?.n ?? 0;
}

export function markFeedbackProcessed(ids: readonly number[]): void {
  if (ids.length === 0) return;
  db()
    .update(rejectFeedback)
    .set({ processed_at: nowIso() })
    .where(and(isNull(rejectFeedback.processed_at), inArray(rejectFeedback.id, [...ids])))
    .run();
}

// --- Instructions
// --------------------------------------------------------------------------------------------------------

export function listRules(): LearnedRule[] {
  return db().select().from(learnedRules).orderBy(asc(learnedRules.id)).all().map(toRule);
}

export function getRule(id: number): LearnedRule {
  const row = db().select().from(learnedRules).where(eq(learnedRules.id, id)).get();
  if (!row) throw new NotFoundError('Instruction not found');
  return toRule(row);
}

/** Active instructions, as injected into the prompts */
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
  return db()
    .insert(learnedRules)
    .values({
      text: input.text,
      enabled: 1,
      origin: input.origin,
      feedback_ids_json: JSON.stringify(input.feedbackIds),
      created_at: now,
      updated_at: now,
    })
    .returning({ id: learnedRules.id })
    .get().id;
}

export function updateRule(
  id: number,
  fields: Partial<{ text: string; enabled: boolean; feedbackIds: readonly number[] }>,
): void {
  getRule(id);
  const { text, enabled, feedbackIds } = fields;
  // A field left undefined is not touched
  db()
    .update(learnedRules)
    .set({
      text,
      enabled: enabled === undefined ? undefined : enabled ? 1 : 0,
      feedback_ids_json: feedbackIds && JSON.stringify(feedbackIds),
      updated_at: nowIso(),
    })
    .where(eq(learnedRules.id, id))
    .run();
}

export function deleteRule(id: number): void {
  getRule(id);
  db().delete(learnedRules).where(eq(learnedRules.id, id)).run();
}

// --- Page settings (settings table) -----------------------------------------------------------------------------

const PROPOSAL_KEY = 'learning.proposal';
const DISMISSED_KEY = 'learning.suggestionDismissedAt';

/** The AI's last proposal, kept until it is accepted or dropped (it was paid for) */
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

/** Dismissed suggestion tier (0: none) */
export function suggestionDismissedAt(): number {
  return Number(readSetting(DISMISSED_KEY) ?? 0) || 0;
}

export function setSuggestionDismissedAt(value: number): void {
  writeSetting(DISMISSED_KEY, value > 0 ? String(value) : null);
}
