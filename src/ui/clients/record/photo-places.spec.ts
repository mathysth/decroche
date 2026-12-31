import { describe, expect, it } from 'vitest';

import { draftOf } from './draft';
import { groupsOf, movePhoto, placedPhotos, placesFor } from './photo-places';
import { record, room } from './record-fixture';

/** « b » sert à l'établissement et à la salle */
const before = record({
  studioPhotoUrls: ['a', 'b', 'd'],
  rooms: [room({ photoUrls: ['b', 'c'] })],
});
const start = () => {
  const draft = draftOf(before);
  return { draft, inRoom: `room-${draft.rooms[0]!.key}` as const };
};

describe('placedPhotos', () => {
  it('montre celles qui sont rangées, la principale d’abord, puis celles qu’on n’a pas gardées', () => {
    const { draft, inRoom } = start();
    movePhoto(draft, 'd', 'studio', '');
    const photos = placedPhotos(groupsOf(draft), {
      record: before,
      collection: null,
    });
    expect(photos.map(({ url, place }) => [url, place])).toEqual([
      ['a', 'main'],
      ['b', 'studio'],
      ['b', inRoom],
      ['c', inRoom],
      ['d', ''],
    ]);
    expect(photos.map(({ view }) => view.caption)).toEqual([
      'Établissement',
      'Établissement',
      'Studio A',
      'Studio A',
      'Pas gardée',
    ]);
  });
});

describe('movePhoto', () => {
  it('met la photo principale en premier', () => {
    const { draft } = start();
    movePhoto(draft, 'b', 'studio', 'main');
    expect(draft.studioPhotoUrls).toEqual(['b', 'a', 'd']);
  });

  it('déplace une photo d’un endroit à l’autre, sans la mettre deux fois', () => {
    const { draft, inRoom } = start();
    movePhoto(draft, 'a', 'main', inRoom);
    movePhoto(draft, 'b', 'studio', inRoom);
    expect(draft.studioPhotoUrls).toEqual(['d']);
    expect(draft.rooms[0]!.photoUrls).toEqual(['c', 'a', 'b']);
  });

  it('retire une photo de l’endroit d’où on la retire, pas de l’autre', () => {
    const { draft, inRoom } = start();
    movePhoto(draft, 'b', inRoom, '');
    expect(draft.rooms[0]!.photoUrls).toEqual(['c']);
    expect(draft.studioPhotoUrls).toEqual(['a', 'b', 'd']);
  });
});

describe('placesFor', () => {
  it('montre un endroit plein sans le proposer, sauf à une photo qui y est déjà', () => {
    const { draft } = start();
    draft.rooms[0]!.photoUrls = ['1', '2', '3', '4', '5'];
    const fullFor = (url: string) =>
      placesFor(groupsOf(draft), url)
        .filter(({ disabled }) => disabled)
        .map(({ label }) => label);
    expect(fullFor('a')).toEqual(['Studio A']);
    expect(fullFor('5')).toEqual([]);
  });
});
