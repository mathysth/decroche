/**
 * Écarts expliqués et consignes apprises :
 *
 * 1. en écartant un candidat, tu dis pourquoi (raison rapide et note) : l'écart va dans l'historique ;
 * 2. « Mettre à jour les consignes » envoie à l'IA (tâche « learning ») les écarts pas encore traités et les consignes
 *    actuelles ; elle propose une liste complète (garder, reformuler, ajouter, retirer), que tu acceptes ou ajustes ;
 *    rien n'est appliqué sans toi ;
 * 3. les consignes actives sont figées sur chaque nouvelle recherche et ajoutées aux prompts système du plan, de la
 *    découverte et de la vérification (logic.ts, withLearnedRules).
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

// --- Écarts -----------------------------------------------------------------------------------------------------------

/** Enregistre l'écart d'un candidat (raison et note, ou « Passer » : code null) */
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

/** Bandeau « N nouveaux écarts : mettre à jour les consignes ? » ; null quand il n'y a rien à proposer */
export function learningSuggestion(): number | null {
  return suggestionCount(unprocessedCount(), suggestionDismissedAt());
}

/** Masque le bandeau jusqu'au prochain palier de 10 écarts */
export function dismissSuggestion(): void {
  const count = unprocessedCount();
  setSuggestionDismissedAt(Math.floor(count / SUGGESTION_STEP) * SUGGESTION_STEP);
}

// --- Consignes figées sur une recherche -------------------------------------------------------------------------------

/** Consignes à figer sur une nouvelle recherche, avec leur empreinte */
export function rulesSnapshot(): { json: string; hash: string } {
  const rules = activeRules();
  return { json: JSON.stringify(rules), hash: rulesHash(rules) };
}

/** Vrai si les consignes actives ne sont plus celles figées sur la recherche */
export function rulesOutdated(snapshot: readonly LearnedRuleSnapshot[]): boolean {
  return rulesHash(snapshot) !== rulesHash(activeRules());
}

// --- Page « Apprentissages » ------------------------------------------------------------------------------------------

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
 * « Mettre à jour les consignes » : un appel à l'IA (payant, budget du mois vérifié avant). La proposition est gardée
 * jusqu'à ce que tu l'acceptes ou l'abandonnes ; rien n'est appliqué ici.
 */
export async function proposeRules(): Promise<RuleProposal> {
  const { feedback, rules, prompt } = pendingPrompt();
  if (feedback.length === 0)
    throw new StateError(
      'Aucun nouvel écart expliqué : écarte des candidats en donnant une raison, puis reviens ici.',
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
    purpose: 'apprentissages : consignes',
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
 * Applique les changements retenus (update, new, remove ; keep n'a rien à faire) et marque comme traités les écarts
 * envoyés à l'IA. Une consigne reformulée garde son état (active ou non) et cumule ses écarts.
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
      throw new StateError(`Trop de consignes : garde-en ${MAX_STORED_RULES} au plus.`);
    markFeedbackProcessed(processedFeedbackIds);
    saveProposal(null);
    setSuggestionDismissedAt(0);
  });
}

export function addManualRule(text: string): number {
  const clean = cleanRuleText(text);
  if (!clean) throw new StateError('Écris la consigne.');
  if (listRules().length >= MAX_STORED_RULES)
    throw new StateError(`Déjà ${MAX_STORED_RULES} consignes : retires-en une avant d’en ajouter.`);
  return insertRule({ text: clean, origin: 'manual', feedbackIds: [] });
}

export function editRule(id: number, fields: { text?: string; enabled?: boolean }): void {
  const text = fields.text === undefined ? undefined : cleanRuleText(fields.text);
  if (text !== undefined && !text) throw new StateError('Écris la consigne.');
  updateRule(id, { text, enabled: fields.enabled });
}

export { deleteRule as removeRule };
