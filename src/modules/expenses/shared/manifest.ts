import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'expenses',
  name: 'Dépenses',
  description: 'Ce que l’entreprise paie, mois par mois : abonnements, frais annuels et achats.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'manage',
  enabledByDefault: true,
};
