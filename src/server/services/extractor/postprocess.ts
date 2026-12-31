/**
 * Nettoyage de la sortie de Claude avant de l'enregistrer : rien d'inventé ne passe (photos hors de la liste, SIRET
 * mal formé, horaires impossibles), les longueurs sont bornées. Fonction pure, testée
 * dans postprocess.spec.ts.
 */
import { cleanFieldValue } from '../../../shared/trade.js';
import type { LeadRecord } from '../../../shared/types.js';
import { isLuhnValid, normalizeEmail, normalizeSiret } from '../../../shared/normalize.js';
import { clip, uniqueStrings } from '../../lib/text.js';
import { recordExtractors } from '../../modules/registry.js';
import { askedFields, type ExtractionOutput } from './schema.js';

export function postprocessExtraction(
  output: ExtractionOutput,
  photoCandidates: readonly string[],
): LeadRecord {
  const allowedPhotos = new Set(photoCandidates);
  const keepPhotos = (urls: readonly string[], max: number) =>
    uniqueStrings(urls)
      .filter((url) => allowedPhotos.has(url))
      .slice(0, max);
  const notes = [...output.notes];

  let siret = normalizeSiret(output.siret);
  if (output.siret && !siret)
    notes.push(`Numéro d'entreprise illisible sur le site : « ${output.siret} »`);
  if (siret && !isLuhnValid(siret)) {
    notes.push(`SIRET/SIREN ${siret} invalide (clé de contrôle) : à vérifier`);
    siret = null;
  }

  const country =
    output.country && /^[A-Za-z]{2}$/.test(output.country.trim())
      ? output.country.trim().toUpperCase()
      : null;

  return {
    activity: output.activity,
    name: clip(output.name, 80),
    description: clip(output.description, 2000),
    address: clip(output.address, 300),
    city: clip(output.city, 120),
    country,
    phones: uniqueStrings(output.phones.map((phone) => phone.slice(0, 30))).slice(0, 5),
    emails: uniqueStrings(output.emails.map((email) => normalizeEmail(email) ?? '')).slice(0, 5),
    contactName: clip(output.contactName, 120),
    siret,
    legalName: clip(output.legalName, 120),
    instagram: clip(output.instagram, 300),
    website: clip(output.website, 300),
    rooms: [],
    openingHours: [],
    ...Object.assign({}, ...recordExtractors().map(({ clean }) => clean(output, { keepPhotos }))),
    studioPhotoUrls: keepPhotos(output.studioPhotoUrls, 10),
    custom: Object.fromEntries(
      askedFields().map(({ id, field }) => [id, cleanFieldValue(field, output.custom?.[id])]),
    ),
    confidence: Math.min(
      1,
      Math.max(0, Number.isFinite(output.confidence) ? output.confidence : 0),
    ),
    notes: notes.map((note) => note.slice(0, 500)).slice(0, 30),
  };
}
