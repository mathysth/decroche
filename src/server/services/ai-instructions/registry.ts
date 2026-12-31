/**
 * Registre des prompts système de l'application : identifiant, langue et texte de base. Les textes restent
 * neutres (un module peut les remplacer), définis à côté du code qui les utilise ; ce registre les rassemble pour la page « Instructions », qui les nomme à sa
 * façon (ui/settings/instructions/moments.ts).
 * Un prompt du noyau ajouté ailleurs doit l'être ici aussi, puis lu avec systemPrompt(id) ; un module déclare les siens
 * (`ai.steps`).
 */
import type { AiPromptId } from '../../../shared/ai-instructions.js';
import { EXTRACTION_SYSTEM } from '../extractor/prompt.js';
import { FREE_EMAIL_PROMPT } from '../writer/free-email.js';
import { CALL_SCRIPT_PROMPT, EMAIL_VARIANTS_PROMPT } from '../writer/prompts.js';

export interface AiPromptDefinition {
  id: AiPromptId;
  language: 'fr' | 'en';
  base: string;
}

export const AI_PROMPTS: Record<AiPromptId, AiPromptDefinition> = {
  call_script: {
    id: 'call_script',
    language: 'fr',
    base: CALL_SCRIPT_PROMPT,
  },
  email_variants: {
    id: 'email_variants',
    language: 'fr',
    base: EMAIL_VARIANTS_PROMPT,
  },
  free_email: {
    id: 'free_email',
    language: 'fr',
    base: FREE_EMAIL_PROMPT,
  },
  extraction: {
    id: 'extraction',
    language: 'fr',
    base: EXTRACTION_SYSTEM,
  },
};
