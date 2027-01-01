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
  { id: 1, slug: 'price', label: 'Price, budget', description: 'Too expensive.' },
  { id: 2, slug: null, label: 'Already has a tool', description: '' },
  { id: 3, slug: 'other', label: 'Other', description: 'Too vague.' },
];
const NOTE = 'Too expensive. They say: “we don’t have the budget this year”.';
const answer = (fields) => ({
  summary: 'Does not have the budget.',
  reasons: [1],
  quote: '',
  newLabel: '',
  newDescription: '',
  ...fields,
});

it('keeps only known reasons, “Other” only when there is nothing else', () => {
  const ids = (reasons) => normalizeReading(answer({ reasons }), NOTE, REASONS).reasonIds;
  expect(ids([1, 1, 99, 3])).toEqual([1]);
  expect(ids([3])).toEqual([3]);
  expect(ids([99])).toEqual([3]);
});

it('adds a reason only if none has that name yet', () => {
  const read = (newLabel) =>
    normalizeReading(answer({ reasons: [], newLabel, newDescription: 'x' }), NOTE, REASONS);
  expect(read('already has a tool')).toMatchObject({ reasonIds: [2], proposed: null });
  expect(read('No network')).toMatchObject({
    reasonIds: [],
    proposed: { label: 'No network', description: 'x' },
  });
});

it('keeps the note when the AI sums nothing up', () => {
  expect(normalizeReading(answer({ summary: ' ' }), NOTE, REASONS).summary).toBe(NOTE);
});

it('only quotes words from the note', () => {
  expect(verbatimQuote("« We don't have the budget this year »", NOTE)).toBe(
    "We don't have the budget this year",
  );
  expect(verbatimQuote('We’ll see next year', NOTE)).toBeNull();
  expect(verbatimQuote('', NOTE)).toBeNull();
});

it('gives the AI the reasons, the source and the note', () => {
  const prompt = readingPrompt({ note: NOTE, source: 'call' }, REASONS, 'Studio');
  expect(prompt).toContain('- 1: Price, budget. Too expensive.');
  expect(prompt).toContain('Only if no other one fits.');
  expect(prompt).toContain('Kind of client: Studio');
  expect(withInstructions('Rules', ' Be formal. ')).toContain('Be formal.');
  expect(withInstructions('Rules', ' ')).toBe('Rules');
});

const row = (id, note = 'Too expensive') => ({
  id,
  note,
  summary: null,
  quote: null,
  reasonIds: [1],
  refusedAt: '2026-12-01T10:00:00.000Z',
  client: { city: null, activity: 'studio' },
});

it('never exceeds what the AI accepts to read, and knows what it has read', () => {
  const kinds = new Map([['studio', 'Studio']]);
  const { ids, prompt } = synthesisPrompt([row(7), row(9)], REASONS, kinds);
  expect(ids).toEqual([7, 9]);
  expect(prompt).toContain('1. 2026-12-01, Studio, unknown city\n   Refusal: Too expensive');
  const many = Array.from({ length: 400 }, (_, index) => row(index, 'a'.repeat(300)));
  const long = synthesisPrompt(many, REASONS, kinds);
  expect(long.prompt.length).toBeLessThan(60_000);
  expect(long.ids.length).toBeLessThan(300);
});

it('links the objections to the refusals that were read', () => {
  const content = normalizeSynthesis(
    {
      overview: ' The price. ',
      objections: [
        { title: 'Price', detail: 'Too expensive', refusals: [2, 2, 40] },
        { title: ' ', detail: '', refusals: [1] },
      ],
      sectorInsights: ['', 'Small budgets'],
      productIdeas: [{ idea: 'Short plan', why: 'Budget' }],
    },
    [7, 9],
  );
  expect(content).toEqual({
    overview: 'The price.',
    objections: [{ title: 'Price', detail: 'Too expensive', count: 1, refusalIds: [9] }],
    sectorInsights: ['Small budgets'],
    productIdeas: [{ idea: 'Short plan', why: 'Budget' }],
  });
});

it('writes to come back with their refusal and your answer', () => {
  const prompt = recontactPrompt(
    { name: 'Alma', record: { city: 'Lyon', photos: ['x.jpg'] } },
    { ...row(1), quote: 'no budget' },
    { label: 'Price, budget', solutionText: 'A plan at €9' },
  );
  expect(prompt).toContain('Their words: “no budget”');
  expect(prompt).toContain('A plan at €9');
  expect(prompt).not.toContain('x.jpg');
});
