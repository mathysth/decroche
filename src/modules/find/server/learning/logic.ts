/**
 * Explained rejections and learned instructions, pure part (tested in logic.spec.ts):
 *
 * - the “Consignes apprises” block added at the end of the system prompts of the plan, the discovery and the
 *   verification
 *   (stable: it only changes if the instructions change, the prompt cache stays valid);
 * - the fingerprint of the instructions frozen on a search;
 * - the message sent to the AI to reword rejections into instructions, and the tidying of its proposal.
 */
import { createHash } from 'node:crypto';

import { z } from 'zod';

import { type AiProvider, costUsd, MAX_RULES } from '../../../../sdk/server.js';

import {
  REJECT_REASONS,
  type DiscoveryItem,
  type LearnedRule,
  type LearnedRuleSnapshot,
  type RejectCandidateSnapshot,
  type RejectFeedback,
  type RejectReasonCode,
  type RuleChange,
} from '../../shared/types.js';
import { SEARCH_RULES } from '../search/prompts.js';

/** Maximum length of an instruction */
export const RULE_MAX_LENGTH = 300;
/** Saved instructions at most (manual additions included) */
export const MAX_STORED_RULES = 30;
/** Rejections sent at most per update (the most recent) */
export const MAX_FEEDBACK_PER_UPDATE = 150;
/** Suggestion banner every N unprocessed explained rejections */
export const SUGGESTION_STEP = 10;

export const REJECT_REASON_LABELS = Object.fromEntries(
  REJECT_REASONS.map((reason) => [reason.code, reason.label]),
) as Record<RejectReasonCode, string>;

/** Title of the block in the prompts: reused as is so the model recognizes it from one call to the next */
export const RULES_HEADING = 'Rules learned from earlier rejections (to be followed):';

export function cleanRuleText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, RULE_MAX_LENGTH);
}

/** Instructions in a stable order (by identifier), texts cleaned, empty ones removed */
export function stableRules(rules: readonly LearnedRuleSnapshot[]): LearnedRuleSnapshot[] {
  return rules
    .map((rule) => ({ id: rule.id, text: cleanRuleText(rule.text) }))
    .filter((rule) => rule.text.length > 0)
    .sort((a, b) => a.id - b.id);
}

/** Block added to the system prompts; empty string without instructions (the prompt stays identical to before) */
export function rulesBlock(rules: readonly LearnedRuleSnapshot[]): string {
  const list = stableRules(rules);
  if (list.length === 0) return '';
  return [
    '## Learned rules',
    '',
    'The founder rejected earlier candidates and explained why. These rules come from those rejections: apply them when you plan, search and judge candidates (they lower the fit or exclude, as each rule says). They never override the hard rules above.',
    '',
    RULES_HEADING,
    ...list.map((rule) => `- ${rule.text}`),
  ].join('\n');
}

/** System prompt with the instructions last: everything before remains a prefix common to all searches */
export function withLearnedRules(system: string, rules: readonly LearnedRuleSnapshot[]): string {
  const block = rulesBlock(rules);
  return block ? `${system}\n\n${block}` : system;
}

/**
 * Short fingerprint of the instructions (identifiers and texts): two searches with the same hash had the same
 * instructions
 */
export function rulesHash(rules: readonly LearnedRuleSnapshot[]): string {
  return createHash('sha256')
    .update(JSON.stringify(stableRules(rules).map((rule) => [rule.id, rule.text])))
    .digest('hex')
    .slice(0, 16);
}

/** Tolerant reading of the JSON frozen on the search; null (search from before) = no instructions */
export function parseRulesSnapshot(json: string | null): LearnedRuleSnapshot[] {
  if (!json) return [];
  try {
    const value = JSON.parse(json) as unknown;
    if (!Array.isArray(value)) return [];
    return stableRules(
      value.filter(
        (entry): entry is LearnedRuleSnapshot =>
          !!entry &&
          typeof entry === 'object' &&
          typeof (entry as LearnedRuleSnapshot).id === 'number' &&
          typeof (entry as LearnedRuleSnapshot).text === 'string',
      ),
    );
  } catch {
    return [];
  }
}

/** Candidate as it is at the time of the rejection (kept in the history even if the search is deleted) */
export function candidateSnapshot(item: DiscoveryItem): RejectCandidateSnapshot {
  return {
    name: item.name,
    city: item.city,
    country: item.country,
    entityType: item.entityType,
    website: item.website,
    fitScore: item.fitScore,
    aiReason: (item.fitReason ?? item.discoveryNote)?.trim().slice(0, 500) || null,
  };
}

/**
 * Banner “N new rejections”: shown at every tier of SUGGESTION_STEP unprocessed explained rejections, as long as that
 * tier has not been dismissed. `dismissedAt` is the dismissed tier (0 at the start).
 */
export function suggestionCount(unprocessed: number, dismissedAt: number): number | null {
  const milestone = Math.floor(unprocessed / SUGGESTION_STEP) * SUGGESTION_STEP;
  return milestone >= SUGGESTION_STEP && milestone > dismissedAt ? unprocessed : null;
}

// --- AI call -----------------------------------------------------------------------------------------------------

/**
 * Structured output of the rewording. Deliberately simple (a single nullable field, no numeric bounds) to stay within
 * what Claude's and OpenAI's strict outputs accept; everything is checked again by normalizeProposal.
 */
export const RuleProposalOutputSchema = z.object({
  summary: z.string(),
  rules: z.array(
    z.object({
      action: z.enum(['keep', 'update', 'new', 'remove']),
      ruleId: z.number().nullable(),
      text: z.string(),
      feedbackIds: z.array(z.number()),
      why: z.string(),
    }),
  ),
});
export type RuleProposalOutput = z.infer<typeof RuleProposalOutputSchema>;

export const LEARNING_SYSTEM = `You maintain a short list of search rules for a prospect search tool. The user reviews the candidates found by an AI search and rejects some of them, giving a reason. You turn those rejections into a few short, general rules that the next searches (planning, web discovery and verification of each candidate) will follow.

${SEARCH_RULES}

## Your task

You receive the current rules (with their id and whether they are enabled) and the new rejections (with their id, reason, optional note, the candidate and the search it came from). Return the complete proposed rule set:

- One entry per current rule, with its ruleId and an action: "keep" (unchanged, same text), "update" (better wording, or broadened / narrowed by the new rejections; give the new text) or "remove" (contradicted by the new rejections or redundant with another rule).
- "new" entries (ruleId null) for patterns that no current rule covers.
- feedbackIds: the ids of the new rejections that support this entry (empty for a "keep" that no new rejection touches).
- why: one short French sentence explaining the change.
- summary: two French sentences at most on what changes overall.

## Writing good rules

- French, imperative, one sentence, under 200 characters, about a kind of business or a signal, never about one named business (for example, rules that mean "Reject national franchises" or "Lower the score of businesses with no public address").
- General enough to apply to other cities and searches; no city names unless the rejections clearly target an area-wide issue.
- Generalise only from a clear pattern: a single rejection with no note is weak evidence; prefer to fold it into an existing rule or skip it. Several rejections with the same reason are strong evidence.
- "A duplicate" rejections are handled automatically: ignore them unless the note reveals a pattern (for example the same business listed under two names).
- "Outside the area" means the area was not respected: a rule may ask to check the address against the requested area more strictly.
- Keep the list short: at most ${MAX_RULES} rules, merge overlapping ones. Never weaken the hard rules above.
- Disabled rules stay in the list with "keep" unless the new rejections make them obsolete ("remove").`;

function candidateLine(candidate: RejectCandidateSnapshot): string {
  const place = [candidate.city, candidate.country].filter(Boolean).join(', ');
  const parts = [
    candidate.name,
    place && `(${place})`,
    candidate.entityType && `type ${candidate.entityType}`,
    candidate.website && `site ${candidate.website}`,
    candidate.fitScore !== null && `AI score ${candidate.fitScore}/100`,
  ].filter(Boolean);
  return parts.join(' ');
}

/** User message for the rewording */
export function learningPrompt(
  feedback: readonly RejectFeedback[],
  rules: readonly Pick<LearnedRule, 'id' | 'text' | 'enabled'>[],
): string {
  const current = rules.length
    ? rules
        .map((rule) => `[${rule.id}] (${rule.enabled ? 'enabled' : 'disabled'}) ${rule.text}`)
        .join('\n')
    : '(none yet)';
  const rejections = feedback
    .map((entry) =>
      [
        `[${entry.id}] Reason: ${entry.code ? REJECT_REASON_LABELS[entry.code] : 'none'}`,
        entry.note ? `Note: “${entry.note}”` : '',
        `Candidate: ${candidateLine(entry.candidate)}`,
        entry.candidate.aiReason ? `The AI had kept it because: ${entry.candidate.aiReason}` : '',
        `Search: “${entry.searchPrompt}”`,
      ]
        .filter(Boolean)
        .join('\n  '),
    )
    .join('\n');
  return `Current rules:\n${current}\n\nNew rejections:\n${rejections || '(none)'}`;
}

/**
 * AI proposal → reliable list of changes: unknown identifiers fixed, texts cleaned, rejections limited to those sent,
 * instructions forgotten by the AI kept as is. Order: existing instructions (by id), then new ones.
 */
export function normalizeProposal(
  output: RuleProposalOutput,
  existing: readonly Pick<LearnedRule, 'id' | 'text'>[],
  sentFeedbackIds: readonly number[],
): RuleChange[] {
  const byId = new Map(existing.map((rule) => [rule.id, rule]));
  const sent = new Set(sentFeedbackIds);
  const seen = new Set<number>();
  const kept: RuleChange[] = [];
  const added: RuleChange[] = [];
  const ids = (list: readonly number[]) =>
    [...new Set(list.map((id) => Math.round(id)).filter((id) => sent.has(id)))].sort(
      (a, b) => a - b,
    );

  for (const entry of output.rules) {
    const text = cleanRuleText(entry.text);
    const why = entry.why.replace(/\s+/g, ' ').trim().slice(0, 300);
    const ruleId = entry.ruleId === null ? null : Math.round(entry.ruleId);
    const current = ruleId !== null ? byId.get(ruleId) : undefined;
    if (current) {
      if (seen.has(current.id)) continue;
      seen.add(current.id);
      let action: RuleChange['action'] = entry.action === 'new' ? 'update' : entry.action;
      if (action === 'update' && (!text || text === current.text)) action = 'keep';
      kept.push({
        action,
        ruleId: current.id,
        text: action === 'update' ? text : current.text,
        previousText: current.text,
        feedbackIds: ids(entry.feedbackIds),
        why,
      });
      continue;
    }
    // Unknown instruction: only a new instruction with a text makes sense
    if (entry.action === 'remove' || entry.action === 'keep' || !text) continue;
    if (added.some((change) => change.text.toLowerCase() === text.toLowerCase())) continue;
    added.push({
      action: 'new',
      ruleId: null,
      text,
      previousText: null,
      feedbackIds: ids(entry.feedbackIds),
      why,
    });
  }

  for (const rule of existing) {
    if (seen.has(rule.id)) continue;
    kept.push({
      action: 'keep',
      ruleId: rule.id,
      text: rule.text,
      previousText: rule.text,
      feedbackIds: [],
      why: '',
    });
  }
  kept.sort((a, b) => (a.ruleId ?? 0) - (b.ruleId ?? 0));
  const room = Math.max(0, MAX_RULES - kept.filter((change) => change.action !== 'remove').length);
  return [...kept, ...added.slice(0, room)];
}

/**
 * Estimated cost of an instruction update: input tokens ≈ characters / 3.5 (system prompt included, without cache),
 * output ≈ 60 tokens per returned instruction plus the summary. High end of the range: better to announce a bit more.
 */
export function estimateLearningUsd(input: {
  model: string;
  provider: AiProvider;
  userPrompt: string;
  ruleCount: number;
  feedbackCount: number;
}): number {
  const inputTokens = Math.ceil((LEARNING_SYSTEM.length + input.userPrompt.length) / 3.5) + 200;
  const rulesOut = Math.min(MAX_RULES, input.ruleCount + Math.ceil(input.feedbackCount / 3));
  const outputTokens = 150 + rulesOut * 90;
  return costUsd(
    input.model,
    { inputTokens, outputTokens, cacheWriteTokens: 0, cacheReadTokens: 0 },
    input.provider,
  );
}
