import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'competitors',
  name: 'Concurrents',
  description:
    'Chez qui tes clients sont déjà, ce qu’ils y paient, et quoi leur dire. L’IA lit le site de chaque concurrent.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'sell',
  enabledByDefault: true,
  uses: ['find'],
};
