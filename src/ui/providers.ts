/** Fournisseurs d'IA : libellés affichés */
import type { AiProvider } from '../shared/types';
import { tr } from '../shared/i18n';

export function providerName(provider: AiProvider): string {
  return provider === 'openai' ? 'OpenAI' : tr('Claude');
}
