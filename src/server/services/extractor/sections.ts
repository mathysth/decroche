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
          priceCents: z
            .number()
            .int()
            .describe('Displayed price including tax, in cents (€25 → 2500)'),
        }),
      ),
      photoUrls: z
        .array(z.string())
        .describe('Up to 5 URLs taken from the list of candidate photos'),
    }),
  ),
});
const HoursSchema = z.object({
  openingHours: z.array(
    z.object({
      weekday: z.number().int().describe('0 = Sunday, 1 = Monday … 6 = Saturday'),
      startMin: z.number().int().describe('Minutes since midnight (10 a.m. → 600)'),
      endMin: z
        .number()
        .int()
        .describe('Minutes since midnight; after midnight: 1440 + minutes (2 a.m. → 1560)'),
    }),
  ),
});
const OnSiteSchema = z.object({
  amenities: z
    .array(z.enum(RECORD_AMENITY_IDS))
    .describe(
      'Only what the website explicitly states (Wi-Fi, toilets, parking, food and drink…); otherwise an empty list',
    ),
  smoking: z
    .enum([...SMOKING_VALUES, 'unknown'])
    .describe('Smoking rule written on the website; unknown if the website says nothing about it'),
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
    rules: `- rooms: one entry per room or bookable space. equipment: short list of concrete items (“Pearl Export drum kit”, “SSL console”). capacity: number of people; surfaceM2: floor area in m², integer. photoUrls: up to 5 photos that clearly show this room (room name in the URL or the alt text).
- prices: prices as displayed, including tax, converted to cents (€25 → 2500; €12.50 → 1250). durationMin: length of the service in minutes (“per hour” → 60, “3-hour session” → 180, “full day”: the stated length, otherwise null). A price shared by all rooms is repeated in each room. Prices for memberships, classes or packages not tied to a room go in notes, not in prices.`,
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
                  label: clip(label, 80) ?? 'Price',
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
            `${price.label}: ${(price.priceCents / 100).toFixed(2)} € (${price.durationMin ?? '?'} min)`,
        ),
      })),
    }),
  },
  hours: {
    schema: HoursSchema.shape,
    rules: `- openingHours: weekday 0 = Sunday … 6 = Saturday; minutes since midnight; a closing time after midnight is written as 1440 + minutes (2 a.m. → 1560). “Open 24 hours” → 0 to 1440. Opening hours not found → empty list.`,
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
    rules: `- amenities: tick only what the website explicitly states, from the list provided: wifi, toilets, parking, step-free-access, wheelchair-accessible, outdoor-space (terrace, garden), air-conditioning, kitchen (kitchen available for use), sound-system, stage…; bar if there is a bar; on-site-catering if they serve food or offer their own catering; outside-catering-allowed if an outside caterer is permitted. Infer nothing from a photo or from habit (“a reception hall must have toilets”: no). Nothing written → empty list.
- smoking: non_smoking (no smoking), outdoor_area (outdoor smoking area, smoking terrace), designated_area (smoking room or dedicated smoking area), smoking (smoking allowed indoors); unknown if the website says nothing about it.`,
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
          ? `\nThese fields only apply to: ${kinds.map(({ id }) => id).join(', ')}. Leave them empty for the others.`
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
