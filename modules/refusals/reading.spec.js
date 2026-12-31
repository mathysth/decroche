import { expect, it } from 'vitest';

import {
  normalizeReading,
  normalizeSynthesis,
  readingPrompt,
  recontactPrompt,
  synthesisPrompt,
  verbatimQuote,
  withInstructions,
} from './reading.js';

const REASONS = [
  { id: 1, slug: 'price', label: 'Prix, budget', description: 'Trop cher.' },
  { id: 2, slug: null, label: 'Déjà équipé', description: '' },
  { id: 3, slug: 'other', label: 'Autre', description: 'Trop vague.' },
];
const NOTE = 'Trop cher. Il dit : « on n’a pas le budget cette année ».';
const answer = (fields) => ({
  summary: 'N’a pas le budget.',
  reasons: [1],
  quote: '',
  newLabel: '',
  newDescription: '',
  ...fields,
});

it('ne garde que des raisons connues, « Autre » seulement à défaut', () => {
  const ids = (reasons) => normalizeReading(answer({ reasons }), NOTE, REASONS).reasonIds;
  expect(ids([1, 1, 99, 3])).toEqual([1]);
  expect(ids([3])).toEqual([3]);
  expect(ids([99])).toEqual([3]);
});

it('ajoute une raison seulement si aucune n’a déjà ce nom', () => {
  const read = (newLabel) =>
    normalizeReading(answer({ reasons: [], newLabel, newDescription: 'x' }), NOTE, REASONS);
  expect(read('déjà équipé')).toMatchObject({ reasonIds: [2], proposed: null });
  expect(read('Pas de réseau')).toMatchObject({
    reasonIds: [],
    proposed: { label: 'Pas de réseau', description: 'x' },
  });
});

it('garde la note quand l’IA ne résume rien', () => {
  expect(normalizeReading(answer({ summary: ' ' }), NOTE, REASONS).summary).toBe(NOTE);
});

it('ne cite que des mots de la note', () => {
  expect(verbatimQuote("« On n'a pas le budget cette année »", NOTE)).toBe(
    "On n'a pas le budget cette année",
  );
  expect(verbatimQuote('On verra l’an prochain', NOTE)).toBeNull();
  expect(verbatimQuote('', NOTE)).toBeNull();
});

it('dit à l’IA les raisons, la source et la note', () => {
  const prompt = readingPrompt({ note: NOTE, source: 'call' }, REASONS, 'Studio');
  expect(prompt).toContain('- 1 : Prix, budget. Trop cher.');
  expect(prompt).toContain('Seulement si aucune autre ne convient.');
  expect(prompt).toContain('Type de client : Studio');
  expect(withInstructions('Règles', ' Vouvoie. ')).toContain('Vouvoie.');
  expect(withInstructions('Règles', ' ')).toBe('Règles');
});

const row = (id, note = 'Trop cher') => ({
  id,
  note,
  summary: null,
  quote: null,
  reasonIds: [1],
  refusedAt: '2026-12-01T10:00:00.000Z',
  client: { city: null, activity: 'studio' },
});

it('ne dépasse pas ce que l’IA accepte de lire, et sait ce qu’elle a lu', () => {
  const kinds = new Map([['studio', 'Studio']]);
  const { ids, prompt } = synthesisPrompt([row(7), row(9)], REASONS, kinds);
  expect(ids).toEqual([7, 9]);
  expect(prompt).toContain('1. 2026-12-01, Studio, ville inconnue\n   Refus : Trop cher');
  const many = Array.from({ length: 400 }, (_, index) => row(index, 'a'.repeat(300)));
  const long = synthesisPrompt(many, REASONS, kinds);
  expect(long.prompt.length).toBeLessThan(60_000);
  expect(long.ids.length).toBeLessThan(300);
});

it('relie les objections aux refus lus', () => {
  const content = normalizeSynthesis(
    {
      overview: ' Le prix. ',
      objections: [
        { title: 'Prix', detail: 'Trop cher', refusals: [2, 2, 40] },
        { title: ' ', detail: '', refusals: [1] },
      ],
      sectorInsights: ['', 'Petits budgets'],
      productIdeas: [{ idea: 'Offre courte', why: 'Budget' }],
    },
    [7, 9],
  );
  expect(content).toEqual({
    overview: 'Le prix.',
    objections: [{ title: 'Prix', detail: 'Trop cher', count: 1, refusalIds: [9] }],
    sectorInsights: ['Petits budgets'],
    productIdeas: [{ idea: 'Offre courte', why: 'Budget' }],
  });
});

it('écrit pour revenir avec son refus et ta réponse', () => {
  const prompt = recontactPrompt(
    { name: 'Alma', record: { city: 'Lyon', photos: ['x.jpg'] } },
    { ...row(1), quote: 'pas le budget' },
    { label: 'Prix, budget', solutionText: 'Une offre à 9 €' },
  );
  expect(prompt).toContain('Ses mots : « pas le budget »');
  expect(prompt).toContain('Une offre à 9 €');
  expect(prompt).not.toContain('x.jpg');
});
