import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'find',
  name: 'Trouver',
  description:
    'Tu demandes, l’IA cherche de nouveaux clients sur le web et dans des bases de lieux gratuites, vérifie chacun, et apprend de ce que tu écartes.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'prospect',
  enabledByDefault: true,
  events: [
    { name: 'find.accepted', about: 'Une fiche trouvée vient de devenir un client.', remote: true },
    {
      name: 'find.finished',
      about: 'Une recherche de clients vient de finir ou de s’arrêter.',
      remote: true,
    },
  ],
  env: [
    {
      name: 'FSQ_HF_TOKEN',
      description: 'Pour lire la base de Foursquare. Elle est gratuite.',
      required: false,
      inApp: true,
    },
    {
      name: 'GOOGLE_PLACES_API_KEY',
      description: 'Pour compléter un téléphone ou un site',
      required: false,
      inApp: true,
    },
  ],
};
