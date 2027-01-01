import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'builder',
  name: 'Module builder',
  description:
    'Tell the AI what you need: it writes a real module, with its pages, charts and data. You see the result beside it, and you can change everything.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'manage',
  // The modules shipped with Décroche run on it
  always: true,
  uses: ['find'],
  settings: [
    {
      key: 'maxCost',
      type: 'number',
      label: 'Cost of one AI request, at most',
      help: 'Once it reaches this amount, it stops and gives you what is written.',
      default: 3,
      min: 0.2,
      max: 30,
      unit: '$',
    },
  ],
};
