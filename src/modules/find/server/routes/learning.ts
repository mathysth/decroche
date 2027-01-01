/**
 * “Learnings” page: history of explained discards and learned instructions injected into the lead search prompts. Only
 * POST /propose calls the AI (paid, monthly budget checked first).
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
  .string({ message: 'Instruction: text expected' })
  .trim()
  .min(1, 'Write the instruction')
  .max(RULE_MAX_LENGTH, `Instruction: at most ${RULE_MAX_LENGTH} characters`);
const FeedbackIds = z.array(z.number().int().positive()).max(1000);

learningRouter.get('/', (_req, res) => {
  res.json(learningOverview());
});

/** Asks the AI for a new list of instructions from the discards not yet processed; nothing is applied */
learningRouter.post('/propose', async (_req, res) => {
  await proposeRules();
  res.json(learningOverview());
});

/** Drops the current proposal (the discards remain to be processed) */
learningRouter.delete('/proposal', (_req, res) => {
  discardProposal();
  res.json(learningOverview());
});

/** Saves the proposal's accepted changes and marks its discards as processed */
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

/** Hides the “N new discards” banner until the next step of 10 */
learningRouter.post('/suggestion/dismiss', (_req, res) => {
  dismissSuggestion();
  res.json(learningOverview());
});
