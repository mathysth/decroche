/**
 * Ce qu'un lieu annonce sur son site : Wi-Fi, toilettes, accès, sonorisation, restauration, bar, et sa règle sur
 * le tabac. Une seule liste pour tout le lieu : un site le décrit dans son ensemble, rarement salle par salle.
 *
 * Les identifiants sont gardés dans les fiches : ils ne changent pas.
 */
import { trServer } from './i18n.js';

const GROUPS = [
  {
    id: 'features',
    label: 'Caractéristiques',
    items: {
      toilets: 'Toilettes',
      kitchen: 'Cuisine',
      view: 'Vue',
      'step-free-access': 'Accès de plain-pied',
      elevator: 'Ascenseur',
      soundproofed: 'Insonorisé',
      'natural-light': 'Lumière naturelle',
      'outdoor-space': 'Extérieur ou terrasse',
      parking: 'Parking',
      wifi: 'Wi-Fi',
      'air-conditioning': 'Climatisation',
      heating: 'Chauffage',
      cloakroom: 'Vestiaire',
      'wheelchair-accessible': 'Accessible en fauteuil roulant',
    },
  },
  {
    id: 'equipment',
    label: 'Équipements',
    items: {
      tables: 'Tables',
      chairs: 'Chaises',
      'sound-system': 'Enceintes ou sonorisation',
      microphone: 'Micro',
      'projector-screen': 'Vidéoprojecteur et écran',
      lighting: 'Éclairage',
      stage: 'Scène',
      'dance-floor': 'Piste de danse',
    },
  },
  {
    id: 'catering',
    label: 'Restauration',
    items: {
      bar: 'Bar',
      'on-site-catering': 'Restauration sur place',
      'outside-catering-allowed': 'Traiteur extérieur autorisé',
    },
  },
] as const;

type Group = (typeof GROUPS)[number];
type KeysOf<T> = T extends Group ? keyof T['items'] : never;
export type RecordAmenity = KeysOf<Group>;

/** Proposés à l'IA et dans la fiche, dans l'ordre des familles */
export const RECORD_AMENITY_IDS = GROUPS.flatMap(({ items }) => Object.keys(items)) as [
  RecordAmenity,
  ...RecordAmenity[],
];

export interface RecordAmenityGroup {
  id: string;
  label: string;
  items: { id: RecordAmenity; label: string }[];
}
export const amenityGroups = (): RecordAmenityGroup[] =>
  GROUPS.map(({ id, label, items }) => ({
    id,
    label: trServer(label),
    items: Object.entries(items).map(([item, text]) => ({
      id: item as RecordAmenity,
      label: trServer(text),
    })),
  }));

export function isRecordAmenity(value: unknown): value is RecordAmenity {
  return RECORD_AMENITY_IDS.includes(value as RecordAmenity);
}

/** Sans doublon ni clé inconnue, dans l'ordre de la liste */
export function cleanAmenities(values: readonly unknown[] | null | undefined): RecordAmenity[] {
  const found = new Set((values ?? []).filter(isRecordAmenity));
  return RECORD_AMENITY_IDS.filter((id) => found.has(id));
}

const SMOKING = {
  non_smoking: 'Non-fumeur',
  outdoor_area: 'Espace fumeur extérieur',
  designated_area: 'Espace fumeur dédié',
  smoking: 'Fumeur',
} as const;
export type Smoking = keyof typeof SMOKING;
export const SMOKING_VALUES = Object.keys(SMOKING) as [Smoking, ...Smoking[]];

export const smokingLabel = (value: Smoking): string => trServer(SMOKING[value]);
export function isSmoking(value: unknown): value is Smoking {
  return typeof value === 'string' && Object.hasOwn(SMOKING, value);
}
