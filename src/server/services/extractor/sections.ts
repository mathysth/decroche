/**
 * The parts of the record that a business type can ask for (`sections`): what the AI additionally reads on its site,
 * the tidying up, where nothing made up or impossible gets through, and what we say about it to the AI that writes.
 */
import { z } from 'zod';

import {
  cleanAmenities,
  isSmoking,
  RECORD_AMENITY_IDS,
  SMOKING_VALUES,
} from '../../../shared/amenities.js';
import {
  leadKind,
  leadKinds,
  RECORD_SECTIONS,
  sectionsOf,
  type RecordSection,
} from '../../../shared/trade.js';
import type { LeadRecord, RecordRoom } from '../../../shared/types.js';
import { clip, uniqueStrings } from '../../lib/text.js';

const RoomsSchema = z.object({
  rooms: z.array(
    z.object({
      name: z.string(),
      capacity: z.number().int().nullable(),
      surfaceM2: z.number().int().nullable(),
      equipment: z.array(z.string()),
      prices: z.array(
        z.object({
          label: z.string(),
          durationMin: z.number().int().nullable(),
          priceCents: z.number().int().describe('Prix affiché TTC en centimes (25 € → 2500)'),
        }),
      ),
      photoUrls: z
        .array(z.string())
        .describe('Jusqu’à 5 URL prises dans la liste des photos candidates'),
    }),
  ),
});
const HoursSchema = z.object({
  openingHours: z.array(
    z.object({
      weekday: z.number().int().describe('0 = dimanche, 1 = lundi … 6 = samedi'),
      startMin: z.number().int().describe('Minutes depuis minuit (10 h → 600)'),
      endMin: z
        .number()
        .int()
        .describe('Minutes depuis minuit ; après minuit : 1440 + minutes (2 h → 1560)'),
    }),
  ),
});
const OnSiteSchema = z.object({
  amenities: z
    .array(z.enum(RECORD_AMENITY_IDS))
    .describe(
      'Seulement ce que le site affirme explicitement (Wi-Fi, toilettes, parking, restauration…) ; liste vide sinon',
    ),
  smoking: z
    .enum([...SMOKING_VALUES, 'unknown'])
    .describe('Règle tabac écrite sur le site ; unknown si le site n’en dit rien'),
});

const positiveInt = (value: number | null, max: number): number | null =>
  value !== null && Number.isInteger(value) && value >= 1 && value <= max ? value : null;

interface Tools {
  /** Drops made-up photos */
  keepPhotos: (urls: readonly string[], max: number) => string[];
}
interface Section {
  schema: z.ZodRawShape;
  /** Lines added to the site reading rules */
  rules: string;
  clean: (output: unknown, tools: Tools) => Partial<LeadRecord>;
  facts?: (record: LeadRecord) => Record<string, unknown>;
}

const SECTIONS: Record<RecordSection, Section> = {
  rooms: {
    schema: RoomsSchema.shape,
    rules: `- rooms : une entrée par salle ou espace réservable. equipment : liste courte d'éléments concrets (« Batterie Pearl Export », « Console SSL »). capacity : nombre de personnes ; surfaceM2 : surface en m², entier. photoUrls : jusqu'à 5 photos qui montrent clairement cette salle (nom de salle dans l'URL ou le texte alternatif).
- prices : prix tels qu'affichés, TTC, convertis en centimes (25 € → 2500 ; 12,50 € → 1250). durationMin : durée de la prestation en minutes (« l'heure » → 60, « la séance de 3 h » → 180, « la journée » : la durée indiquée, sinon null). Un tarif commun à toutes les salles se répète dans chaque salle. Les tarifs d'abonnement, de cours ou de forfaits non liés à une salle vont dans notes, pas dans prices.`,
    clean: (output, { keepPhotos }) => ({
      rooms: RoomsSchema.parse(output)
        .rooms.slice(0, 20)
        .flatMap((room): RecordRoom[] => {
          const name = clip(room.name, 80);
          if (!name) return [];
          return [
            {
              name,
              capacity: positiveInt(room.capacity, 100_000),
              surfaceM2: positiveInt(room.surfaceM2, 100_000),
              equipment: uniqueStrings(room.equipment.map((item) => item.slice(0, 80))).slice(
                0,
                50,
              ),
              prices: room.prices
                .filter(({ priceCents }) => priceCents >= 0 && priceCents <= 10_000_000)
                .map(({ label, durationMin, priceCents }) => ({
                  label: clip(label, 80) ?? 'Tarif',
                  durationMin:
                    durationMin !== null && durationMin >= 5 && durationMin <= 1440
                      ? durationMin
                      : null,
                  priceCents,
                }))
                .slice(0, 20),
              photoUrls: keepPhotos(room.photoUrls, 5),
            },
          ];
        }),
    }),
    facts: ({ rooms }) => ({
      salles: rooms.map((room) => ({
        nom: room.name,
        capacite: room.capacity,
        surfaceM2: room.surfaceM2,
        equipement: room.equipment.slice(0, 8),
        tarifs: room.prices.map(
          (price) =>
            `${price.label} : ${(price.priceCents / 100).toFixed(2)} € (${price.durationMin ?? '?'} min)`,
        ),
      })),
    }),
  },
  hours: {
    schema: HoursSchema.shape,
    rules: `- openingHours : weekday 0 = dimanche … 6 = samedi ; minutes depuis minuit ; une fermeture après minuit s'écrit 1440 + minutes (2 h → 1560). « 24 h/24 » → 0 à 1440. Horaires introuvables → liste vide.`,
    clean: (output) => ({
      openingHours: HoursSchema.parse(output)
        .openingHours.filter(
          ({ weekday, startMin, endMin }) =>
            weekday >= 0 &&
            weekday <= 6 &&
            startMin >= 0 &&
            startMin <= 1440 &&
            endMin > startMin &&
            endMin <= 1920,
        )
        .slice(0, 50),
    }),
    facts: ({ openingHours }) => ({ horairesConnus: openingHours.length > 0 }),
  },
  'on-site': {
    schema: OnSiteSchema.shape,
    rules: `- amenities : coche uniquement ce que le site affirme explicitement, dans la liste proposée : wifi, toilets, parking, step-free-access, wheelchair-accessible, outdoor-space (terrasse, jardin), air-conditioning, kitchen (cuisine à disposition), sound-system, stage… ; bar s'il a un bar ; on-site-catering s'il sert à manger ou propose son propre traiteur ; outside-catering-allowed si un traiteur extérieur est autorisé. Ne déduis rien d'une photo ou d'une habitude (« une salle de réception a forcément des toilettes » : non). Rien d'écrit → liste vide.
- smoking : non_smoking (non-fumeur), outdoor_area (espace fumeur extérieur, terrasse fumeurs), designated_area (fumoir ou espace fumeur dédié), smoking (fumer autorisé à l'intérieur) ; unknown si le site n'en dit rien.`,
    clean: (output) => {
      const { amenities, smoking } = OnSiteSchema.parse(output);
      return {
        amenities: cleanAmenities(amenities),
        smoking: isSmoking(smoking) ? smoking : null,
      };
    },
  },
};

/** The types that ask for this part */
const kindsWith = (section: RecordSection) =>
  leadKinds().filter(({ sections }) => sections?.includes(section));
/** What the AI must look for, based on the types of the enabled modules */
const wanted = () => RECORD_SECTIONS.filter((section) => kindsWith(section).length);

export const sectionShapes = (): z.ZodRawShape =>
  Object.assign({}, ...wanted().map((section) => SECTIONS[section].schema)) as z.ZodRawShape;

/**
 * Added to the base text, even when replaced in the settings: without them, the AI would not know how to fill in these
 * fields
 */
export function sectionRules(): string {
  const all = leadKinds().length;
  return wanted()
    .map((section) => {
      const kinds = kindsWith(section);
      const only =
        kinds.length < all
          ? `\nCes champs-là ne valent que pour : ${kinds.map(({ id }) => id).join(', ')}. Vides pour les autres.`
          : '';
      return SECTIONS[section].rules + only;
    })
    .join('\n');
}

/** Nothing that its type does not ask for goes into the record */
export const cleanSections = (activity: string, output: unknown, tools: Tools) =>
  Object.assign(
    {},
    ...sectionsOf(activity).map((section) => SECTIONS[section].clean(output, tools)),
  ) as Partial<LeadRecord>;

/** For writing an e-mail or a sales pitch */
export function sectionFacts(record: LeadRecord): Record<string, unknown> {
  const sections = sectionsOf(record.activity);
  if (!sections.length) return {};
  return {
    type: leadKind(record.activity)?.about,
    ...Object.assign({}, ...sections.map((section) => SECTIONS[section].facts?.(record) ?? {})),
    photosPretes: record.studioPhotoUrls.length,
  };
}
