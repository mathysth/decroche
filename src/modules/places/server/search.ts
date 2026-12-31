/** Où trouver des studios et des lieux dans les bases ouvertes */
import { simplifyText, type PlaceKindInfo, type ServerModule } from '../../../sdk/server.js';

/**
 * Types de lieux et leur correspondance dans chaque source. Codes NAF rév. 2 (l'API Recherche d'entreprises refuse
 * encore les codes NAF 2025 en filtre ; à mettre à jour en janvier 2027). Tags OSM vérifiés sur le wiki OSM et taginfo ;
 * catégories Overture : taxonomy.primary ; Foursquare : morceaux de libellés de catégories.
 */
export const targets: readonly PlaceKindInfo[] = [
  {
    id: 'rehearsal_studio',
    label: 'Studios de répétition',
    hint: 'Des groupes y louent une salle à l’heure',
    entityType: 'studio',
    // Le code couvre aussi les labels et les éditeurs : on garde les noms qui évoquent un studio
    naf: [
      {
        code: '59.20Z',
        label: 'Enregistrement sonore et édition musicale',
        keywords: ['studio', 'répétition'],
      },
    ],
    osm: ['studio~^(rehearsal|musical_instrument_practice)$'],
    overture: ['recording_and_rehearsal_studio'],
    foursquare: ['Rehearsal'],
    enabledByDefault: true,
  },
  {
    id: 'recording_studio',
    label: 'Studios d’enregistrement',
    hint: 'Enregistrement, mixage, production',
    entityType: 'studio',
    naf: [
      {
        code: '59.20Z',
        label: 'Enregistrement sonore et édition musicale',
        keywords: ['studio', 'enregistrement', 'recording'],
      },
    ],
    osm: ['studio~^(audio|music|recording)$'],
    overture: ['recording_and_rehearsal_studio'],
    foursquare: ['Recording Studio'],
    enabledByDefault: true,
  },
  {
    id: 'concert_venue',
    label: 'Salles de concert et de spectacle',
    hint: 'Théâtres, auditoriums et centres culturels compris',
    entityType: 'venue',
    naf: [{ code: '90.04Z', label: 'Gestion de salles de spectacles', keywords: [] }],
    osm: ['amenity=music_venue', 'amenity=arts_centre'],
    overture: [
      'music_venue',
      'jazz_and_blues_venue',
      'performing_arts_venue',
      'theatre_venue',
      'auditorium',
      'festival_venue',
    ],
    foursquare: [
      'Music Venue',
      'Concert Hall',
      'Jazz and Blues Venue',
      'Rock Club',
      'Performing Arts Venue',
    ],
    enabledByDefault: true,
  },
  {
    id: 'club',
    label: 'Clubs et discothèques',
    hint: 'Karaokés compris',
    entityType: 'venue',
    naf: [
      {
        code: '93.29Z',
        label: 'Autres activités récréatives et de loisirs (discothèques comprises)',
        keywords: ['discothèque', 'club', 'salle', 'concert'],
      },
    ],
    osm: ['amenity=nightclub'],
    overture: ['nightlife_venue', 'karaoke_venue'],
    foursquare: ['Night Club'],
    enabledByDefault: true,
  },
  {
    id: 'bar_live',
    label: 'Bars et cafés-concerts',
    hint: 'Beaucoup n’ont pas de scène : à choisir si tu vises les bars',
    entityType: 'venue',
    naf: [
      {
        code: '56.30Z',
        label: 'Débits de boissons',
        keywords: ['concert', 'live', 'scène', 'club'],
      },
    ],
    osm: ['live_music=yes'],
    overture: [],
    foursquare: [],
    enabledByDefault: false,
  },
  {
    id: 'event_venue',
    label: 'Salles de réception',
    hint: 'Mariages, séminaires, salons',
    entityType: 'venue',
    naf: [
      {
        code: '82.30Z',
        label: 'Organisation de foires, salons professionnels et congrès',
        keywords: ['salle', 'espace', 'lieu', 'réception'],
      },
      {
        code: '68.20B',
        label: 'Location de biens immobiliers (salles de réception)',
        keywords: ['salle', 'réception', 'séminaire'],
      },
    ],
    osm: ['amenity=events_venue', 'amenity=conference_centre'],
    overture: ['event_venue', 'exhibition_and_trade_fair_venue'],
    foursquare: ['Event Space', 'Convention Center'],
    enabledByDefault: true,
  },
  {
    id: 'music_school',
    label: 'Écoles de musique',
    hint: 'Elles ont souvent des salles à louer',
    entityType: 'venue',
    naf: [{ code: '85.52Z', label: 'Enseignement culturel', keywords: ['musique'] }],
    osm: ['amenity=music_school'],
    overture: ['music_school'],
    foursquare: ['Music School'],
    enabledByDefault: false,
  },
];

/** Un studio de radio ou de télévision ne se loue pas aux musiciens */
const BROADCAST = /\b(radio|fm|tv|tele|television|france televisions|podcast)\b/;

export const search: ServerModule['search'] = {
  targets,
  reject: ({ name, kind }) =>
    kind === 'studio' && BROADCAST.test(simplifyText(name))
      ? 'Studio de radio ou de télévision'
      : null,
  /** Valeurs par défaut d'avant qui n'ont pas d'équivalent exact dans un type de lieu */
  legacyTags: {
    'studio~^(audio|music|recording|musical_instrument_practice|rehearsal)$': [
      'recording_studio',
      'rehearsal_studio',
    ],
  },
};
