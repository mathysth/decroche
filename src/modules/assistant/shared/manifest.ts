import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'assistant',
  name: 'Assistant',
  description:
    'A conversation with your data: it reads, answers, and prepares actions you confirm with one click.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'prospect',
  enabledByDefault: true,
  uses: ['find'],
  settings: [
    {
      key: 'instructions',
      label: 'Instructions',
      help: 'Added to every question, for the whole team.',
      type: 'longtext',
      placeholder: 'Always suggest a call before an email.',
      maxLength: 2000,
    },
    {
      key: 'maxCost',
      label: 'Maximum spend per answer',
      help: 'Beyond that, it concludes with what it has already read.',
      type: 'number',
      default: 0.5,
      min: 0.05,
      max: 5,
      unit: '$',
    },
    {
      key: 'memory',
      label: 'Questions kept in memory',
      help: 'The fewer it rereads, the less a long conversation costs.',
      type: 'number',
      default: 8,
      min: 1,
      max: 30,
    },
  ],
};

/** Values of the settings above */
export interface AssistantSettings {
  instructions: string;
  maxCost: number;
  memory: number;
}
