/**
 * Textes de prospection d'un prospect, avec le modèle choisi pour la rédaction (Claude ou OpenAI, réglage « writing ») :
 * script d'appel structuré, et trois propositions pour chaque e-mail de la séquence de suivi, chacune
 * en un seul appel à sortie structurée. Le budget du mois est vérifié avant chaque appel (structuredCall).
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

/** Script d'appel structuré, rangé en texte éditable : voir shared/call-script.ts */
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

/** Trois propositions (courte, chaleureuse, centrée sur un bénéfice) d'un e-mail de la séquence, en un appel */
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

/** Un e-mail écrit, ou repris, selon la consigne donnée ; sans fiche aussi */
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
