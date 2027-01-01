/** Sample record for tests: a studio that lacks nothing */
import type { LeadRecord, RecordRoom } from '../../../shared/types';

export const room = (extra: Partial<RecordRoom> = {}): RecordRoom => ({
  name: 'Studio A',
  capacity: 6,
  surfaceM2: 25,
  equipment: ['Batterie'],
  prices: [{ label: '1 h', durationMin: 60, priceCents: 2_000 }],
  photoUrls: [],
  ...extra,
});

/** Open Monday to Friday, 10 am to 11 pm */
export const record = (extra: Partial<LeadRecord> = {}): LeadRecord => ({
  activity: 'studio',
  name: 'Studio Test',
  description: null,
  address: '3 rue des Arts',
  city: 'Lyon',
  country: 'FR',
  phones: ['04 78 00 00 00'],
  emails: ['contact@studio-test.fr'],
  contactName: 'Marie Dupont',
  siret: null,
  legalName: null,
  instagram: null,
  website: 'https://studio-test.fr',
  amenities: [],
  smoking: null,
  rooms: [room()],
  openingHours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMin: 600, endMin: 1380 })),
  studioPhotoUrls: [],
  confidence: 0.9,
  notes: [],
  ...extra,
});
