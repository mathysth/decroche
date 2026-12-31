import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'assistant',
  name: 'Assistant',
  description:
    'Une conversation avec tes données : il lit, répond, et prépare des actions que tu valides d’un clic.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'prospect',
  enabledByDefault: true,
  uses: ['find', 'expenses'],
  settings: [
    {
      key: 'instructions',
      label: 'Consignes',
      help: 'Ajoutées à chaque question, pour toute l’équipe.',
      type: 'longtext',
      placeholder: 'Propose toujours un appel avant un e-mail.',
      maxLength: 2000,
    },
    {
      key: 'maxCost',
      label: 'Dépense maximale par réponse',
      help: 'Au-delà, il conclut avec ce qu’il a déjà lu.',
      type: 'number',
      default: 0.5,
      min: 0.05,
      max: 5,
      unit: '$',
    },
    {
      key: 'memory',
      label: 'Questions gardées en mémoire',
      help: 'Moins il en relit, moins une longue conversation coûte.',
      type: 'number',
      default: 8,
      min: 1,
      max: 30,
    },
  ],
};

/** Valeurs des réglages ci-dessus */
export interface AssistantSettings {
  instructions: string;
  maxCost: number;
  memory: number;
}
