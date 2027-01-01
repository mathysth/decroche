import { describe, expect, it } from 'vitest';

import { postprocessExtraction } from './postprocess.js';
import type { ExtractionOutput } from './schema.js';

const base: ExtractionOutput = {
  activity: 'studio',
  name: '  Studio   Bleu ',
  description: 'Two rehearsal rooms in Lyon.',
  address: null,
  city: 'Lyon',
  country: 'fr',
  phones: ['04 78 00 00 00', '04 78 00 00 00'],
  emails: ['Contact@Bleu.fr', 'pas-un-email'],
  contactName: null,
  siret: '552 081 317 66522',
  legalName: null,
  instagram: null,
  website: 'https://bleu.fr',
  studioPhotoUrls: ['https://bleu.fr/a.jpg', 'https://bleu.fr/b.jpg', 'https://invente.fr/c.jpg'],
  confidence: 1.4,
  notes: ['No opening hours on Sunday'],
};

const candidates = ['https://bleu.fr/a.jpg', 'https://bleu.fr/b.jpg'];

describe('postprocessExtraction', () => {
  it('cleans up the record without making anything up', () => {
    const record = postprocessExtraction(base, candidates);
    expect(record.name).toBe('Studio Bleu');
    expect(record.country).toBe('FR');
    expect(record.phones).toEqual(['04 78 00 00 00']);
    expect(record.emails).toEqual(['contact@bleu.fr']);
    expect(record.siret).toBe('55208131766522');
    expect(record.studioPhotoUrls).toEqual(candidates);
    expect(record.confidence).toBe(1);
    expect(record.notes).toEqual(['No opening hours on Sunday']);
  });

  it('discards a SIRET with a wrong check digit and reports it', () => {
    const record = postprocessExtraction({ ...base, siret: '12345678901234' }, candidates);
    expect(record.siret).toBeNull();
    expect(record.notes.some((note) => note.includes('invalide'))).toBe(true);
  });

  it('reports an unreadable company number', () => {
    const record = postprocessExtraction({ ...base, siret: 'RCS Lyon B 123' }, candidates);
    expect(record.siret).toBeNull();
    expect(record.notes.some((note) => note.includes('illisible'))).toBe(true);
  });
});
