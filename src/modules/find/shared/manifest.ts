import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'find',
  name: 'Find',
  description:
    'You ask, and AI looks for new clients on the web and in free place databases, checks each one, and learns from the ones you reject.',
  version: '1.0.0',
  author: 'Décroche',
  category: 'prospect',
  enabledByDefault: true,
  events: [
    { name: 'find.accepted', about: 'A found record just became a client.', remote: true },
    {
      name: 'find.finished',
      about: 'A client search just finished or stopped.',
      remote: true,
    },
  ],
  env: [
    {
      name: 'FSQ_HF_TOKEN',
      description: 'To read the Foursquare database. It’s free.',
      required: false,
      inApp: true,
    },
    {
      name: 'GOOGLE_PLACES_API_KEY',
      description: 'To add a missing phone number or website',
      required: false,
      inApp: true,
    },
  ],
};
