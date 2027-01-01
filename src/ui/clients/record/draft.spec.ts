import { describe, expect, it } from 'vitest';

import {
  copyRoom,
  draftOf,
  durationText,
  merge,
  newHours,
  newPrice,
  newRoom,
  readAmount,
  readCount,
  readDraft,
  readDuration,
  sameReading,
  type RecordDraft,
} from './draft';
import { record, room } from './record-fixture';

const fieldsOf = (draft: RecordDraft) => readDraft(draft).problems.map(({ field }) => field);

describe('ce qu’on tape', () => {
  it('lit une durée comme on la dit', () => {
    for (const text of ['1h30', '1 h 30', '1:30', '90', '90 min', '1,5 h'])
      expect(readDuration(text)).toBe(90);
    // Un nombre seul : des heures jusqu'à 24, des minutes au-delà
    expect(readDuration('2')).toBe(120);
    expect(readDuration('45')).toBe(45);
    expect(readDuration('1 heure')).toBe(60);
  });

  it('distingue une durée vide d’une durée illisible ou refusée par le serveur', () => {
    expect(readDuration('')).toBeNull();
    for (const text of ['la journée', '2 min', '25 h']) expect(readDuration(text)).toBeNaN();
  });

  it('écrit une durée comme on la dit', () => {
    expect([30, 60, 90, 65].map(durationText)).toEqual(['30 min', '1 h', '1 h 30', '1 h 05']);
  });

  it('ne devine pas un prix manquant : zéro s’écrit', () => {
    expect(readAmount('45,50')).toBe(4_550);
    expect(readAmount('1 200 €')).toBe(120_000);
    expect(readAmount('0')).toBe(0);
    for (const text of ['', 'sur devis', '999 999']) expect(readAmount(text)).toBeNaN();
  });

  it('lit un nombre entier, une personne au moins', () => {
    expect(readCount('1 200')).toBe(1_200);
    expect(readCount(' ')).toBeNull();
    for (const text of ['0', '12,5', 'une dizaine']) expect(readCount(text)).toBeNaN();
  });
});

describe('la fiche et son brouillon', () => {
  it('rend la fiche telle quelle quand on n’a rien changé', () => {
    const before = record({
      rooms: [room({ prices: [{ label: 'Forfait', durationMin: null, priceCents: 4_550 }] })],
      // Le samedi, il ferme à 2 h du matin
      openingHours: [...record().openingHours, { weekday: 6, startMin: 600, endMin: 1560 }],
    });
    expect(readDraft(draftOf(before))).toEqual({
      record: { ...before, custom: {} },
      problems: [],
    });
  });

  it('range ensemble les jours qui ont les mêmes heures', () => {
    const { openingHours } = draftOf(
      record({
        openingHours: [
          { weekday: 0, startMin: 600, endMin: 1560 },
          { weekday: 2, startMin: 600, endMin: 1380 },
          { weekday: 1, startMin: 600, endMin: 1380 },
        ],
      }),
    );
    expect(openingHours).toMatchObject([
      { start: '10:00', end: '23:00', days: [1, 2] },
      { start: '10:00', end: '02:00', days: [0] },
    ]);
  });

  it('nomme ce qu’on a laissé sans nom, et oublie une ligne vide', () => {
    const draft = draftOf(record());
    draft.rooms = [
      {
        ...newRoom(),
        prices: [{ ...newPrice(), duration: '2h', amount: '40' }, newPrice()],
      },
    ];
    expect(readDraft(draft).record.rooms).toMatchObject([
      { name: 'Salle 1', prices: [{ label: '2 h', durationMin: 120, priceCents: 4_000 }] },
    ]);
  });

  it('complète l’adresse de son site et retire les espaces du SIRET', () => {
    const draft = { ...draftOf(record()), website: 'www.exemple.fr', siret: '123 456 789' };
    expect(readDraft(draft).record).toMatchObject({
      website: 'https://www.exemple.fr',
      siret: '123456789',
    });
  });

  it('dit quel champ corriger', () => {
    const draft = draftOf(record());
    draft.description = 'a'.repeat(2_001);
    draft.rooms[0]!.capacity = 'une dizaine';
    draft.rooms[0]!.prices[0]!.amount = '';
    draft.openingHours.push(
      { ...newHours([]), start: '09:00' },
      { ...newHours([]), start: '12:00', end: '11:00' },
      { ...newHours([]), start: '09:00', end: '12:00', days: [] },
    );
    expect(fieldsOf(draft)).toEqual([
      'rooms.0.capacity',
      'rooms.0.prices.0.amount',
      'openingHours.1.end',
      'openingHours.2.end',
      'openingHours.3.days',
      'description',
    ]);
  });
});

describe('ses horaires', () => {
  const split = (lines: number) =>
    Array.from({ length: lines }, (_, line) => ({
      ...newHours([]),
      start: `0${line}:00`,
      end: `0${line}:30`,
    }));

  it('acceptent des heures différentes chaque jour, et s’arrêtent où le serveur refuserait', () => {
    expect(fieldsOf({ ...draftOf(record()), openingHours: split(7) })).toEqual([]);
    expect(fieldsOf({ ...draftOf(record()), openingHours: split(8) })).toEqual(['openingHours']);
  });
});

describe('sameReading', () => {
  it('ne compte pas comme un changement la même chose écrite autrement', () => {
    const [draft, before] = [draftOf(record()), readDraft(draftOf(record()))];
    draft.rooms[0]!.prices[0]!.duration = '60 min';
    expect(sameReading(readDraft(draft), before)).toBe(true);
    draft.rooms[0]!.prices[0]!.duration = '2 h';
    expect(sameReading(readDraft(draft), before)).toBe(false);
  });

  it('ne confond pas un nombre illisible avec un champ vide', () => {
    const empty = record({ rooms: [room({ capacity: null })] });
    const draft = draftOf(empty);
    draft.rooms[0]!.capacity = 'beaucoup';
    expect(sameReading(readDraft(draft), readDraft(draftOf(empty)))).toBe(false);
  });
});

describe('merge', () => {
  it('garde ce qu’on a tapé et prend le reste', () => {
    const draft = { ...draftOf(record()), name: 'Studio Neuf' };
    const merged = merge(draft, record(), record({ name: 'Studio Relu', city: 'Villeurbanne' }));
    expect(merged).toMatchObject({ name: 'Studio Neuf', city: 'Villeurbanne' });
  });

  it('ne touche pas aux lignes quand le serveur renvoie ce qu’on vient de taper', () => {
    const draft = draftOf(record());
    draft.rooms[0]!.name = 'Grande salle';
    const merged = merge(draft, record(), readDraft(draft).record);
    expect(merged.rooms).toBe(draft.rooms);
  });
});

describe('lignes ajoutées', () => {
  it('duplique une salle sans son nom ni ses photos, et sans la lier à l’autre', () => {
    const [first] = draftOf(
      record({ rooms: [room({ photoUrls: ['https://studio.fr/a.jpg'] })] }),
    ).rooms;
    const copy = copyRoom(first!);
    expect(copy).toMatchObject({
      name: '',
      capacity: '6',
      prices: [{ amount: '20' }],
      photoUrls: [],
    });
    expect(copy.key).not.toBe(first!.key);
    copy.equipment.push('Piano');
    expect(first!.equipment).toEqual(['Batterie']);
  });

  it('propose d’autres heures pour les jours où il n’y a rien', () => {
    expect(newHours(draftOf(record()).openingHours).days).toEqual([6, 0]);
  });
});
