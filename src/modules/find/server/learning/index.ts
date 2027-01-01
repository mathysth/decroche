/**
 * Explained rejections and learned instructions:
 *
 * 1. when rejecting a candidate, you say why (quick reason and note): the rejection goes into the history;
 * 2. “Update the instructions” sends the AI (task “learning”) the rejections not yet processed and the current
 *    instructions; it proposes a complete list (keep, reword, add, remove), which you accept or adjust;
 *    nothing is applied without you;
 * 3. the active instructions are frozen on each new search and added to the system prompts of the plan, the
 *    discovery and the verification (logic.ts, withLearnedRules).
 */
import {
  modelFor,
  StateError,
  structuredCall,
  systemPrompt,
  transaction,
} from '../../../../sdk/server.js';
import type {
  DiscoveryItem,
  LearnedRuleSnapshot,
  LearningResponse,
  RejectReasonInput,
  RuleChange,
  RuleProposal,
} from '../../shared/types.js';
import {
  activeRules,
  deleteRule,
  getRule,
  insertFeedback,
  insertRule,
  listFeedback,
  listRules,
  markFeedbackProcessed,
  saveProposal,
  setSuggestionDismissedAt,
  storedProposal,
  suggestionDismissedAt,
  unprocessedCount,
  unprocessedFeedback,
  updateRule,
  withdrawFeedback,
} from '../db/learning.js';
import {
  candidateSnapshot,
  cleanRuleText,
  estimateLearningUsd,
  learningPrompt,
  MAX_FEEDBACK_PER_UPDATE,
  MAX_STORED_RULES,
  normalizeProposal,
  RuleProposalOutputSchema,
  rulesHash,
  SUGGESTION_STEP,
  suggestionCount,
} from './logic.js';

// --- Rejections
// -----------------------------------------------------------------------------------------------------------

/** Records a candidate's rejection (reason and note, or “Skip”: code null) */
export function recordRejection(
  item: DiscoveryItem,
  searchPrompt: string,
  reason: RejectReasonInput,
): void {
  insertFeedback({
    itemId: item.id,
    searchId: item.searchId,
    searchPrompt,
    code: reason.code,
    note: reason.note,
    candidate: candidateSnapshot(item),
  });
}

export { withdrawFeedback };

/** Banner “N new rejections: update the instructions?”; null when there is nothing to propose */
export function learningSuggestion(): number | null {
  return suggestionCount(unprocessedCount(), suggestionDismissedAt());
}

/** Hides the banner until the next tier of 10 rejections */
export function dismissSuggestion(): void {
  const count = unprocessedCount();
  setSuggestionDismissedAt(Math.floor(count / SUGGESTION_STEP) * SUGGESTION_STEP);
}

// --- Instructions frozen on a search -------------------------------------------------------------------------------

/** Instructions to freeze on a new search, with their fingerprint */
export function rulesSnapshot(): { json: string; hash: string } {
  const rules = activeRules();
  return { json: JSON.stringify(rules), hash: rulesHash(rules) };
}

/** True if the active instructions are no longer those frozen on the search */
export function rulesOutdated(snapshot: readonly LearnedRuleSnapshot[]): boolean {
  return rulesHash(snapshot) !== rulesHash(activeRules());
}

// --- “Learnings” page ------------------------------------------------------------------------------------------

function pendingPrompt() {
  const feedback = unprocessedFeedback(MAX_FEEDBACK_PER_UPDATE);
  const rules = listRules();
  return { feedback, rules, prompt: learningPrompt(feedback, rules) };
}

export function learningOverview(): LearningResponse {
  const { feedback, rules, prompt } = pendingPrompt();
  const model = modelFor('learning');
  return {
    feedback: listFeedback(),
    rules,
    unprocessed: unprocessedCount(),
    suggestion: learningSuggestion(),
    estimateUsd: estimateLearningUsd({
      model: model.model,
      provider: model.provider,
      userPrompt: prompt,
      ruleCount: rules.length,
      feedbackCount: feedback.length,
    }),
    model,
    proposal: storedProposal(),
  };
}

/**
 * “Update the instructions”: an AI call (paid, month's budget checked first). The proposal is kept until you accept or
 * drop it; nothing is applied here.
 */
export async function proposeRules(): Promise<RuleProposal> {
  const { feedback, rules, prompt } = pendingPrompt();
  if (feedback.length === 0)
    throw new StateError(
      'No new rejections with a reason: reject candidates and give a reason, then come back here.',
    );
  const model = modelFor('learning');
  const sentIds = feedback.map((entry) => entry.id);
  const { data, costUsd } = await structuredCall({
    provider: model.provider,
    model: model.model,
    system: systemPrompt('learning_rules'),
    user: prompt,
    schema: RuleProposalOutputSchema,
    leadId: null,
    purpose: 'learning: instructions',
    maxTokens: 8_000,
  });
  const proposal: RuleProposal = {
    changes: normalizeProposal(data, rules, sentIds),
    summary: data.summary.trim().slice(0, 600),
    feedbackIds: sentIds,
    costUsd,
    provider: model.provider,
    model: model.model,
    createdAt: new Date().toISOString(),
  };
  saveProposal(proposal);
  return proposal;
}

export function discardProposal(): void {
  saveProposal(null);
}

/**
 * Applies the selected changes (update, new, remove; keep has nothing to do) and marks the rejections sent to the AI as
 * processed. A reworded instruction keeps its state (active or not) and accumulates its rejections.
 */
export function applyRuleChanges(
  changes: readonly Pick<RuleChange, 'action' | 'ruleId' | 'text' | 'feedbackIds'>[],
  processedFeedbackIds: readonly number[],
): void {
  transaction(() => {
    for (const change of changes) {
      const text = cleanRuleText(change.text);
      if (change.action === 'new') {
        if (!text) continue;
        insertRule({ text, origin: 'ai', feedbackIds: change.feedbackIds });
        continue;
      }
      if (change.ruleId === null) continue;
      const current = getRule(change.ruleId);
      if (change.action === 'remove') deleteRule(current.id);
      else if (change.action === 'update' || change.action === 'keep') {
        const feedbackIds = [...new Set([...current.feedbackIds, ...change.feedbackIds])];
        updateRule(current.id, {
          ...(change.action === 'update' && text ? { text } : {}),
          feedbackIds,
        });
      }
    }
    if (listRules().length > MAX_STORED_RULES)
      throw new StateError(`Too many instructions: keep at most ${MAX_STORED_RULES}.`);
    markFeedbackProcessed(processedFeedbackIds);
    saveProposal(null);
    setSuggestionDismissedAt(0);
  });
}

export function addManualRule(text: string): number {
  const clean = cleanRuleText(text);
  if (!clean) throw new StateError('Write the instruction.');
  if (listRules().length >= MAX_STORED_RULES)
    throw new StateError(
      `Already ${MAX_STORED_RULES} instructions: remove one before adding more.`,
    );
  return insertRule({ text: clean, origin: 'manual', feedbackIds: [] });
}

export function editRule(id: number, fields: { text?: string; enabled?: boolean }): void {
  const text = fields.text === undefined ? undefined : cleanRuleText(fields.text);
  if (text !== undefined && !text) throw new StateError('Write the instruction.');
  updateRule(id, { text, enabled: fields.enabled });
}

export { deleteRule as removeRule };
