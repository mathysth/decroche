import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'custom',
  name: 'Modules sur mesure',
  description:
    'Crée tes propres modules sans code : des chantiers, du matériel prêté, des candidatures… avec leur page et leur place chez chaque client.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'follow',
  enabledByDefault: true,
  uses: ['builder'],
};
