/**
 * Où va chaque photo de la fiche : avec celles de l'établissement, la première étant la principale, ou dans une
 * salle. Une même photo peut servir aux deux.
 */
import { tr } from '../../../shared/i18n';
import type { LeadDetail } from '../../../shared/types';
import type { SelectOption } from '../../components/ui/UiSelect.vue';
import type { PhotoMark } from '../../modules/types';
import { allLeadPhotos, viewerPhotos, type ViewerPhoto } from '../../photos';
import { roomName, type RecordDraft } from './draft';

/** Limites du serveur (LeadRecordSchema) */
const MAX_STUDIO_PHOTOS = 10;
const MAX_ROOM_PHOTOS = 5;

/** `room-3` : la salle dont la clé est 3 ; vide : pas gardée */
type GroupPlace = 'studio' | `room-${number}`;
export type Place = '' | 'main' | GroupPlace;
type Photos = Pick<RecordDraft, 'studioPhotoUrls' | 'rooms'>;

export interface PhotoGroup {
  place: GroupPlace;
  title: string;
  max: number;
  urls: string[];
}

export const groupsOf = ({ studioPhotoUrls, rooms }: Photos): PhotoGroup[] => [
  {
    place: 'studio',
    title: tr('Établissement'),
    max: MAX_STUDIO_PHOTOS,
    urls: studioPhotoUrls,
  },
  ...rooms.map((room, index) => ({
    place: `room-${room.key}` as const,
    title: roomName(room, index),
    max: MAX_ROOM_PHOTOS,
    urls: room.photoUrls,
  })),
];

export interface PlacedPhoto {
  url: string;
  /** Vide : pas gardée */
  group: GroupPlace | '';
  /** Ce que montre son menu */
  place: Place;
  /** Rang dans la visionneuse */
  index: number;
  view: ViewerPhoto;
}

/** Dans l'ordre de l'écran : celles qui sont rangées, puis toutes les autres qu'on connaît */
export function placedPhotos(
  groups: readonly PhotoGroup[],
  { record, collection }: Pick<LeadDetail, 'record' | 'collection'>,
  marks: (url: string) => PhotoMark[] = () => [],
): PlacedPhoto[] {
  const kept = groups.flatMap(({ place, title, urls }) =>
    urls.map((url, rank) => ({
      url,
      caption: title,
      group: place,
      place: place === 'studio' && !rank ? ('main' as const) : place,
    })),
  );
  const others = allLeadPhotos(record, collection)
    .filter(({ url }) => !kept.some((photo) => photo.url === url))
    .map(({ url }) => ({
      url,
      caption: tr('Pas gardée'),
      group: '' as const,
      place: '' as const,
    }));
  const all = [...kept, ...others];
  const views = viewerPhotos(all, collection, marks);
  return all.map(({ url, group, place }, index) => ({
    url,
    group,
    place,
    index,
    view: views[index]!,
  }));
}

/** Où peut aller cette photo ; un endroit plein se voit, sans se choisir */
export function placesFor(groups: readonly PhotoGroup[], url: string): SelectOption<Place>[] {
  const options = groups.flatMap(({ place, title, max, urls }): SelectOption<Place>[] => {
    const full =
      urls.length >= max && !urls.includes(url)
        ? { disabled: true, hint: tr('Déjà {max} photos', { max }) }
        : {};
    const here = { value: place, label: title, ...full };
    return place === 'studio'
      ? [{ value: 'main', label: tr('Photo principale'), ...full }, here]
      : [here];
  });
  return [...options, { value: '', label: tr('Pas gardée') }];
}

export function movePhoto(photos: Photos, url: string, from: Place, to: Place): void {
  const listOf = (place: Place): string[] | undefined =>
    place === 'main' || place === 'studio'
      ? photos.studioPhotoUrls
      : photos.rooms.find(({ key }) => place === `room-${key}`)?.photoUrls;
  const target = listOf(to);
  for (const list of new Set([listOf(from), target]))
    if (list?.includes(url)) list.splice(list.indexOf(url), 1);
  if (to === 'main') target?.unshift(url);
  else target?.push(url);
}
