import { describe, expect, it } from 'vitest';

import type { CollectionSummary, LeadRecord } from '../shared/types';
import { allLeadPhotos, pageName, photoOrigin, recordPhotos } from './photos';

const pages: CollectionSummary['pages'] = [
  { url: 'https://studio.fr/', title: 'Studio — Accueil', chars: 100 },
  { url: 'https://studio.fr/nos-salles.html', title: 'Nos salles', chars: 100 },
  { url: 'https://studio.fr/?p=12', title: 'Tarifs', chars: 100 },
];

const collection: CollectionSummary = {
  pages,
  emails: [],
  phones: [],
  errors: [],
  photos: [
    {
      url: 'https://studio.fr/a.jpg',
      alt: 'Salle A',
      width: 1200,
      height: 800,
      source: 'img',
      pageUrl: 'https://studio.fr/',
    },
    {
      url: 'https://studio.fr/b.jpg',
      alt: null,
      width: null,
      height: null,
      source: 'img',
      pageUrl: 'https://studio.fr/nos-salles.html',
    },
    // Collection from before Pas de page
    { url: 'https://studio.fr/old.jpg', alt: null, width: null, height: null, source: 'og' },
  ],
};

describe('pageName', () => {
  it('names the first page read « Accueil », even with a trailing slash difference', () => {
    expect(pageName('https://studio.fr', pages)).toBe('Accueil');
    expect(pageName('https://studio.fr/#top', pages)).toBe('Accueil');
  });

  it('turns the last path segment into words', () => {
    expect(pageName('https://studio.fr/nos-salles.html', pages)).toBe('Nos salles');
    expect(pageName('https://studio.fr/fr/tarifs_horaires/', pages)).toBe('Tarifs horaires');
    expect(pageName('https://studio.fr/r%C3%A9server', pages)).toBe('Réserver');
  });

  it('falls back on the page title when the path says nothing', () => {
    expect(pageName('https://studio.fr/?p=12', pages)).toBe('Tarifs');
    expect(pageName('https://other.fr/', [])).toBe('Accueil');
  });
});

describe('photoOrigin', () => {
  it('says which page of their site a photo comes from', () => {
    const origin = photoOrigin('https://studio.fr/b.jpg', collection);
    expect(origin).toMatchObject({
      kind: 'site',
      label: 'Leur site, page Nos salles',
      pageUrl: 'https://studio.fr/nos-salles.html',
    });
    expect(photoOrigin('https://studio.fr/a.jpg', collection).label).toBe(
      'Leur site, page Accueil',
    );
  });

  it('says only « Leur site » for photos collected before pages were noted', () => {
    expect(photoOrigin('https://studio.fr/old.jpg', collection)).toMatchObject({
      kind: 'site',
      label: 'Leur site',
      pageUrl: null,
    });
  });

  it('does not guess for photos missing from the collection', () => {
    expect(photoOrigin('https://cdn.test/x.jpg', collection)).toMatchObject({
      kind: 'unknown',
      label: 'Origine inconnue',
    });
    expect(photoOrigin('https://cdn.test/x.jpg', null).kind).toBe('unknown');
  });
});

describe('recordPhotos / allLeadPhotos', () => {
  const record = {
    studioPhotoUrls: ['https://studio.fr/a.jpg'],
    rooms: [
      { name: 'Salle Bleue', photoUrls: ['https://studio.fr/b.jpg', 'https://studio.fr/a.jpg'] },
      { name: ' ', photoUrls: ['https://cdn.test/x.jpg'] },
    ],
  } as unknown as LeadRecord;

  it('lists the chosen photos once, with their room', () => {
    expect(recordPhotos(record)).toEqual([
      { url: 'https://studio.fr/a.jpg', caption: 'Établissement' },
      { url: 'https://studio.fr/b.jpg', caption: 'Salle Bleue' },
      { url: 'https://cdn.test/x.jpg', caption: 'Salle 2' },
    ]);
  });

  it('adds the other photos found on the site after the chosen ones', () => {
    expect(allLeadPhotos(record, collection).map((photo) => photo.url)).toEqual([
      'https://studio.fr/a.jpg',
      'https://studio.fr/b.jpg',
      'https://cdn.test/x.jpg',
      'https://studio.fr/old.jpg',
    ]);
    expect(allLeadPhotos(null, null)).toEqual([]);
  });
});
