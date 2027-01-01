/**
 * Registry of the application's system prompts: identifier, language and base text. The texts stay neutral (a module
 * can replace them), defined next to the code that uses them; this registry gathers them for the “Instructions” page,
 * which names them its own way (ui/settings/instructions/moments.ts). A core prompt added elsewhere must be added here
 * too, then read with systemPrompt(id); a module declares its own (`ai.steps`).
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
