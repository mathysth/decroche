/**
 * Prospecting texts for a lead, with the model chosen for writing (Claude or OpenAI, “writing” setting): structured
 * call script, and three suggestions for each email of the follow-up sequence, each in a single structured-output call.
 * The monthly budget is checked before each call (structuredCall).
 */
import type { EmailContext } from '../../../shared/outbox.js';
import type { EmailKind, EmailVariant, LeadRecord, TextLanguage } from '../../../shared/types.js';
import { modelFor, structuredCall } from '../ai/index.js';
import { formatCallScript } from '../../../shared/call-script.js';
import { systemPrompt } from '../ai-instructions/index.js';
import {
  callScriptUserMessage,
  CallScriptSchema,
  EmailVariantsSchema,
  emailVariantsUserMessage,
  finalizeVariants,
} from './prompts.js';
import {
  finalizeFreeEmail,
  FreeEmailSchema,
  freeEmailUserMessage,
  type FreeEmail,
  type FreeEmailRequest,
} from './free-email.js';

/** Structured call script, stored as editable text: see shared/call-script.ts */
export async function writeCallScript(input: {
  leadId: number;
  record: LeadRecord;
  language: TextLanguage;
  callNotes: string[];
}): Promise<{ callScript: string; costUsd: number }> {
  const { provider, model } = modelFor('writing');
  const { data, costUsd } = await structuredCall({
    provider,
    model,
    system: systemPrompt('call_script'),
    user: callScriptUserMessage(input),
    schema: CallScriptSchema,
    leadId: input.leadId,
    purpose: 'textes',
    maxTokens: 6_000,
  });
  return { callScript: formatCallScript(data, input.language), costUsd };
}

/** Three suggestions (short, warm, focused on one benefit) for a sequence email, in one call */
export async function writeEmailVariants(input: {
  leadId: number;
  kind: EmailKind;
  record: LeadRecord;
  language: TextLanguage;
  callNotes: string[];
  previous: { kind: EmailKind; subject: string | null }[];
  context: EmailContext;
  instruction?: string | null;
}): Promise<{
  variants: Record<EmailVariant, { subject: string; body: string }>;
  costUsd: number;
}> {
  const { provider, model } = modelFor('writing');
  const { data, costUsd } = await structuredCall({
    provider,
    model,
    system: systemPrompt('email_variants'),
    user: emailVariantsUserMessage(input),
    schema: EmailVariantsSchema,
    leadId: input.leadId,
    purpose: 'textes',
    maxTokens: 6_000,
  });
  return { variants: finalizeVariants(data), costUsd };
}

/** An email written, or reworked, following the given instruction; without a record too */
export async function writeFreeEmail(
  input: FreeEmailRequest & { leadId: number },
): Promise<FreeEmail> {
  const { provider, model } = modelFor('writing');
  const { data } = await structuredCall({
    provider,
    model,
    system: systemPrompt('free_email'),
    user: freeEmailUserMessage(input),
    schema: FreeEmailSchema,
    leadId: input.leadId,
    purpose: 'textes',
    maxTokens: 6_000,
  });
  return finalizeFreeEmail(data, input.links);
}
