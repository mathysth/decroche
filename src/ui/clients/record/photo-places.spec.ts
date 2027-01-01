import { describe, expect, it } from 'vitest';

import { draftOf } from './draft';
import { groupsOf, movePhoto, placedPhotos, placesFor } from './photo-places';
import { record, room } from './record-fixture';

/** “b” is used for the business and the room */
const before = record({
  studioPhotoUrls: ['a', 'b', 'd'],
  rooms: [room({ photoUrls: ['b', 'c'] })],
});
const start = () => {
  const draft = draftOf(before);
  return { draft, inRoom: `room-${draft.rooms[0]!.key}` as const };
};

describe('placedPhotos', () => {
  it('shows the placed ones, main first, then those that weren’t kept', () => {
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
      'Business',
      'Business',
      'Studio A',
      'Studio A',
      'Not kept',
    ]);
  });
});

describe('movePhoto', () => {
  it('met la photo principale en premier', () => {
    const { draft } = start();
    movePhoto(draft, 'b', 'studio', 'main');
    expect(draft.studioPhotoUrls).toEqual(['b', 'a', 'd']);
  });

  it('moves a photo from one place to another, without adding it twice', () => {
    const { draft, inRoom } = start();
    movePhoto(draft, 'a', 'main', inRoom);
    movePhoto(draft, 'b', 'studio', inRoom);
    expect(draft.studioPhotoUrls).toEqual(['d']);
    expect(draft.rooms[0]!.photoUrls).toEqual(['c', 'a', 'b']);
  });

  it('removes a photo from the place you remove it from, not from the other', () => {
    const { draft, inRoom } = start();
    movePhoto(draft, 'b', inRoom, '');
    expect(draft.rooms[0]!.photoUrls).toEqual(['c']);
    expect(draft.studioPhotoUrls).toEqual(['a', 'b', 'd']);
  });
});

describe('placesFor', () => {
  it('shows a full place without offering it, except to a photo already there', () => {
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
