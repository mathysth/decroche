import type { LeadRecord } from '../../../sdk/shared.js';

/** Ce que l'IA lit de l'établissement pour écrire un e-mail ou un argumentaire */
export function recordFacts(record: LeadRecord): Record<string, unknown> {
  return {
    type: record.activity === 'studio' ? 'studio de musique' : 'lieu événementiel',
    salles: record.rooms.map((room) => ({
      nom: room.name,
      capacite: room.capacity,
      surfaceM2: room.surfaceM2,
      equipement: room.equipment.slice(0, 8),
      tarifs: room.prices.map(
        (price) =>
          `${price.label} : ${(price.priceCents / 100).toFixed(2)} € (${price.durationMin ?? '?'} min)`,
      ),
    })),
    horairesConnus: record.openingHours.length > 0,
    photosPretes: record.studioPhotoUrls.length,
  };
}
