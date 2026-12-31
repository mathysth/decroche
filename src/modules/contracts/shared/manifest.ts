import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'contracts',
  name: 'Contrats',
  description:
    'Un contrat de prestation par vente, avec tes clauses, le PDF signé et un échéancier qui dit ce qui est dû. Éteint, tes contrats sont gardés, et une vente redevient due en entier dès qu’elle est conclue.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'sell',
  enabledByDefault: true,
};
