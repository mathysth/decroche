/**
 * Page « Apprentissages » : historique des écarts expliqués et consignes apprises injectées dans les prompts
 * de la recherche de prospects. Seul POST /propose appelle l'IA (payant, budget du mois vérifié avant).
 */
import { z } from 'zod';

import { createRouter, idParam, parseBody } from '../../../../sdk/server.js';

import {
  addManualRule,
  applyRuleChanges,
  discardProposal,
  dismissSuggestion,
  editRule,
  learningOverview,
  proposeRules,
  removeRule,
} from '../learning/index.js';
import { RULE_MAX_LENGTH } from '../learning/logic.js';

export const learningRouter = createRouter();

const RuleText = z
  .string({ message: 'Consigne : texte attendu' })
  .trim()
  .min(1, 'Écris la consigne')
  .max(RULE_MAX_LENGTH, `Consigne : ${RULE_MAX_LENGTH} caractères au plus`);
const FeedbackIds = z.array(z.number().int().positive()).max(1000);

learningRouter.get('/', (_req, res) => {
  res.json(learningOverview());
});

/** Demande à l'IA une nouvelle liste de consignes à partir des écarts pas encore traités ; rien n'est appliqué */
learningRouter.post('/propose', async (_req, res) => {
  await proposeRules();
  res.json(learningOverview());
});

/** Abandonne la proposition en cours (les écarts restent à traiter) */
learningRouter.delete('/proposal', (_req, res) => {
  discardProposal();
  res.json(learningOverview());
});

/** Enregistre les changements retenus de la proposition et marque ses écarts comme traités */
learningRouter.post('/apply', (req, res) => {
  const body = parseBody(
    z.object({
      changes: z
        .array(
          z.object({
            action: z.enum(['keep', 'update', 'new', 'remove']),
            ruleId: z.number().int().positive().nullable(),
            text: z.string().max(RULE_MAX_LENGTH * 2),
            feedbackIds: FeedbackIds,
          }),
        )
        .max(60),
      feedbackIds: FeedbackIds,
    }),
    req.body,
  );
  applyRuleChanges(body.changes, body.feedbackIds);
  res.json(learningOverview());
});

learningRouter.post('/rules', (req, res) => {
  const body = parseBody(z.object({ text: RuleText }), req.body);
  addManualRule(body.text);
  res.status(201).json(learningOverview());
});

learningRouter.patch('/rules/:id', (req, res) => {
  const body = parseBody(
    z.object({ text: RuleText.optional(), enabled: z.boolean().optional() }),
    req.body,
  );
  editRule(idParam(req), body);
  res.json(learningOverview());
});

learningRouter.delete('/rules/:id', (req, res) => {
  removeRule(idParam(req));
  res.json(learningOverview());
});

/** Masque le bandeau « N nouveaux écarts » jusqu'au prochain palier de 10 */
learningRouter.post('/suggestion/dismiss', (_req, res) => {
  dismissSuggestion();
  res.json(learningOverview());
});
