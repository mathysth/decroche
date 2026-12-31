/** Ce que l'IA lit en plus sur le site d'un lieu, et la remise au propre : rien d'inventé ni d'impossible ne passe */
import {
  clip,
  uniqueStrings,
  z,
  type RecordExtractor,
  type RecordRoom,
} from '../../../sdk/server.js';
import {
  cleanAmenities,
  isSmoking,
  RECORD_AMENITY_IDS,
  SMOKING_VALUES,
} from '../shared/amenities.js';

const schema = {
  amenities: z
    .array(z.enum(RECORD_AMENITY_IDS))
    .describe(
      'Lieux : seulement ce que le site affirme explicitement pour le lieu (Wi-Fi, toilettes, parking, restauration…) ; liste vide sinon',
    ),
  smoking: z
    .enum([...SMOKING_VALUES, 'unknown'])
    .describe('Lieux : règle tabac écrite sur le site ; unknown si le site n’en dit rien'),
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
};
const Output = z.object(schema);
export type PlaceExtraction = z.infer<typeof Output>;

const positiveInt = (value: number | null, max: number): number | null =>
  value !== null && Number.isInteger(value) && value >= 1 && value <= max ? value : null;

export const recordExtractor: RecordExtractor = {
  schema,
  clean(output, { keepPhotos }) {
    const { amenities, smoking, rooms, openingHours } = Output.parse(output);
    return {
      amenities: cleanAmenities(amenities),
      smoking: isSmoking(smoking) ? smoking : null,
      rooms: rooms.slice(0, 20).flatMap((room): RecordRoom[] => {
        const name = clip(room.name, 80);
        if (!name) return [];
        return [
          {
            name,
            capacity: positiveInt(room.capacity, 100_000),
            surfaceM2: positiveInt(room.surfaceM2, 100_000),
            equipment: uniqueStrings(room.equipment.map((item) => item.slice(0, 80))).slice(0, 50),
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
      openingHours: openingHours
        .filter(
          ({ weekday, startMin, endMin }) =>
            weekday >= 0 &&
            weekday <= 6 &&
            startMin >= 0 &&
            startMin <= 1440 &&
            endMin > startMin &&
            endMin <= 1920,
        )
        .slice(0, 50),
    };
  },
};
