import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'places',
  name: 'Studios et lieux',
  description:
    'Ajoute à une fiche les salles, leurs tarifs, les horaires et les équipements, et cherche des studios de musique et des lieux à louer.',
  version: '1.0.0',
  author: 'Décroche',
  enabledByDefault: true,
  leadKinds: [
    {
      id: 'studio',
      label: 'Studio',
      plural: 'Studios',
      about: 'studio de musique (répétition, enregistrement, mixage)',
      opening:
        'Bonjour, je suis bien chez {name} ? Comment suivez-vous vos réservations aujourd’hui ?',
      words: { fr: 'studios', en: 'studios' },
    },
    {
      id: 'venue',
      label: 'Lieu',
      plural: 'Lieux',
      about: 'lieu événementiel à louer',
      usual: true,
      sized: 'lieu de {seats} places',
      opening:
        'Bonjour, vous louez bien {name} pour des événements ? Comment suivez-vous vos demandes aujourd’hui ?',
      words: { fr: 'lieux?', en: 'venues?' },
    },
  ],
  search: {
    fit: {
      label: 'Propose la location de salles ou des réservations au public',
      description:
        'Répétition ou enregistrement à l’heure ou à la séance, location de salle ou concerts accueillis.',
      short: 'Loue des salles ou prend des réservations',
      no: 'Ne loue pas de salle au public',
      unclear: 'Pas sûr qu’il loue des salles au public',
      check: 'Vérifie qu’il loue ses salles ou prend des réservations.',
      outOfScope: 'Hors cible : ni un studio, ni un lieu qui loue ses salles',
    },
    examples: [
      'Des châteaux de 100 à 300 places autour de Lyon, avec un parc',
      'Des péniches à louer pour des soirées à Paris',
      'Des halles et des domaines qui accueillent des mariages en Provence',
    ],
    columns: [
      {
        key: 'salles',
        label: 'Nombre de salles estimé',
        description:
          'Nombre de salles ou d’espaces réservables, d’après le site (estimation si besoin, dite comme telle).',
        always: true,
      },
      {
        key: 'outil_reservation',
        label: 'Outil de réservation actuel',
        description:
          'Comment on réserve aujourd’hui : logiciel dédié (nom), outil générique (Google Agenda, Calendly…), formulaire, téléphone ou e-mail seulement.',
        always: true,
      },
      {
        key: 'capacite',
        label: 'Capacité',
        description: 'Combien de personnes le lieu accueille, assises et debout.',
        kinds: ['venue'],
        matches: 'capaci|jauge|places|personnes|guests',
      },
      {
        key: 'prix',
        label: 'Prix de location',
        description: 'Prix affiché pour louer le lieu, et pour quelle durée.',
        kinds: ['venue'],
        matches: 'prix|tarif|price|rates?\\b',
      },
    ],
  },
};
