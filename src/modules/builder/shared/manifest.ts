import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'builder',
  name: 'Créateur de modules',
  description:
    'Dis à l’IA ce qu’il te faut : elle écrit un vrai module, avec ses pages, ses graphiques et ses données. Tu vois le résultat à côté, et tu peux tout changer.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'manage',
  // Les modules livrés avec Décroche tournent sur lui
  always: true,
  uses: ['custom', 'find'],
  settings: [
    {
      key: 'maxCost',
      type: 'number',
      label: 'Coût d’une demande à l’IA, au plus',
      help: 'Arrivée à ce montant, elle s’arrête et te rend ce qui est écrit.',
      default: 3,
      min: 0.2,
      max: 30,
      unit: '$',
    },
  ],
};
