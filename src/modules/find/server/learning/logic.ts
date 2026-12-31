/**
 * Écarts expliqués et consignes apprises, partie pure (testée dans logic.spec.ts) :
 *
 * - le bloc « Consignes apprises » ajouté à la fin des prompts système du plan, de la découverte et de la vérification
 *   (stable : il ne change que si les consignes changent, le cache des prompts reste valable) ;
 * - l'empreinte des consignes figées sur une recherche ;
 * - le message envoyé à l'IA pour reformuler les écarts en consignes, et la remise en ordre de sa proposition.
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

/** Longueur maximale d'une consigne */
export const RULE_MAX_LENGTH = 300;
/** Consignes enregistrées au plus (ajouts à la main compris) */
export const MAX_STORED_RULES = 30;
/** Écarts envoyés au plus par mise à jour (les plus récents) */
export const MAX_FEEDBACK_PER_UPDATE = 150;
/** Bandeau de suggestion tous les N écarts expliqués non traités */
export const SUGGESTION_STEP = 10;

export const REJECT_REASON_LABELS = Object.fromEntries(
  REJECT_REASONS.map((reason) => [reason.code, reason.label]),
) as Record<RejectReasonCode, string>;

/** Titre du bloc dans les prompts : repris tel quel pour que le modèle le reconnaisse d'un appel à l'autre */
export const RULES_HEADING = 'Consignes apprises des écarts précédents (à respecter) :';

export function cleanRuleText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, RULE_MAX_LENGTH);
}

/** Consignes dans un ordre stable (par identifiant), textes nettoyés, vides retirés */
export function stableRules(rules: readonly LearnedRuleSnapshot[]): LearnedRuleSnapshot[] {
  return rules
    .map((rule) => ({ id: rule.id, text: cleanRuleText(rule.text) }))
    .filter((rule) => rule.text.length > 0)
    .sort((a, b) => a.id - b.id);
}

/** Bloc ajouté aux prompts système ; chaîne vide sans consigne (le prompt reste identique à avant) */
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

/** Prompt système avec les consignes en dernier : tout ce qui précède reste un préfixe commun aux recherches */
export function withLearnedRules(system: string, rules: readonly LearnedRuleSnapshot[]): string {
  const block = rulesBlock(rules);
  return block ? `${system}\n\n${block}` : system;
}

/** Empreinte courte des consignes (identifiants et textes) : deux recherches au même hash ont eu les mêmes consignes */
export function rulesHash(rules: readonly LearnedRuleSnapshot[]): string {
  return createHash('sha256')
    .update(JSON.stringify(stableRules(rules).map((rule) => [rule.id, rule.text])))
    .digest('hex')
    .slice(0, 16);
}

/** Lecture tolérante du JSON figé sur la recherche ; null (recherche d'avant) = aucune consigne */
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

/** Candidat tel qu'il est au moment de l'écart (gardé dans l'historique même si la recherche est supprimée) */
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
 * Bandeau « N nouveaux écarts » : affiché à chaque palier de SUGGESTION_STEP écarts expliqués non traités, tant que ce
 * palier n'a pas été masqué. `dismissedAt` est le palier masqué (0 au départ).
 */
export function suggestionCount(unprocessed: number, dismissedAt: number): number | null {
  const milestone = Math.floor(unprocessed / SUGGESTION_STEP) * SUGGESTION_STEP;
  return milestone >= SUGGESTION_STEP && milestone > dismissedAt ? unprocessed : null;
}

// --- Appel à l'IA -----------------------------------------------------------------------------------------------------

/**
 * Sortie structurée de la reformulation. Volontairement simple (un seul champ nullable, pas de bornes numériques) pour
 * rester dans ce que les sorties strictes de Claude et d'OpenAI acceptent ; tout est revérifié par normalizeProposal.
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

- French, imperative, one sentence, under 200 characters, about a kind of business or a signal, never about one named business ("Écarter les franchises nationales", "Baisser le score des entreprises sans adresse publique").
- General enough to apply to other cities and searches; no city names unless the rejections clearly target an area-wide issue.
- Generalise only from a clear pattern: a single rejection with no note is weak evidence; prefer to fold it into an existing rule or skip it. Several rejections with the same reason are strong evidence.
- "Doublon" (duplicate) rejections are handled automatically: ignore them unless the note reveals a pattern (for example the same business listed under two names).
- "Hors zone" means the area was not respected: a rule may ask to check the address against the requested area more strictly.
- Keep the list short: at most ${MAX_RULES} rules, merge overlapping ones. Never weaken the hard rules above.
- Disabled rules stay in the list with "keep" unless the new rejections make them obsolete ("remove").`;

function candidateLine(candidate: RejectCandidateSnapshot): string {
  const place = [candidate.city, candidate.country].filter(Boolean).join(', ');
  const parts = [
    candidate.name,
    place && `(${place})`,
    candidate.entityType && `type ${candidate.entityType}`,
    candidate.website && `site ${candidate.website}`,
    candidate.fitScore !== null && `score IA ${candidate.fitScore}/100`,
  ].filter(Boolean);
  return parts.join(' ');
}

/** Message utilisateur de la reformulation */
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
        `[${entry.id}] Raison : ${entry.code ? REJECT_REASON_LABELS[entry.code] : 'aucune'}`,
        entry.note ? `Note : « ${entry.note} »` : '',
        `Candidat : ${candidateLine(entry.candidate)}`,
        entry.candidate.aiReason ? `L'IA l'avait retenu car : ${entry.candidate.aiReason}` : '',
        `Recherche : « ${entry.searchPrompt} »`,
      ]
        .filter(Boolean)
        .join('\n  '),
    )
    .join('\n');
  return `Current rules:\n${current}\n\nNew rejections:\n${rejections || '(none)'}`;
}

/**
 * Proposition de l'IA → liste de changements fiable : identifiants inconnus corrigés, textes nettoyés, écarts limités à
 * ceux envoyés, consignes oubliées par l'IA gardées telles quelles. Ordre : consignes existantes (par id), puis nouvelles.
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
    // Consigne inconnue : seule une nouvelle consigne avec un texte a un sens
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
 * Coût estimé d'une mise à jour des consignes : jetons d'entrée ≈ caractères / 3,5 (prompt système compris, sans cache),
 * sortie ≈ 60 jetons par consigne rendue plus le résumé. Fourchette haute : mieux vaut annoncer un peu plus.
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
