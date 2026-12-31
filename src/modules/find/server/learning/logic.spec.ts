import { describe, expect, it } from 'vitest';

import { MAX_RULES } from '../../../../sdk/server.js';

import type { RejectFeedback } from '../../shared/types.js';
import {
  candidateSnapshot,
  cleanRuleText,
  estimateLearningUsd,
  learningPrompt,
  normalizeProposal,
  parseRulesSnapshot,
  RULES_HEADING,
  rulesBlock,
  rulesHash,
  suggestionCount,
  withLearnedRules,
  type RuleProposalOutput,
} from './logic.js';

const rules = [
  { id: 3, text: 'Écarter les écoles de musique qui ne louent pas de salles' },
  { id: 1, text: 'Baisser le score des chaînes' },
];

describe('rulesBlock / withLearnedRules', () => {
  it('leaves the system prompt untouched without rules', () => {
    expect(rulesBlock([])).toBe('');
    expect(withLearnedRules('SYSTEM', [])).toBe('SYSTEM');
  });

  it('appends a stable block, rules sorted by id, after the system prompt', () => {
    const prompt = withLearnedRules('SYSTEM', rules);
    expect(prompt.startsWith('SYSTEM\n\n')).toBe(true);
    expect(prompt).toContain(RULES_HEADING);
    expect(prompt.indexOf('Baisser le score')).toBeLessThan(prompt.indexOf('Écarter les écoles'));
    // Même consignes dans un autre ordre : même texte (cache des prompts stable)
    expect(withLearnedRules('SYSTEM', [...rules].reverse())).toBe(prompt);
  });

  it('drops empty rules and collapses whitespace', () => {
    expect(rulesBlock([{ id: 1, text: '   ' }])).toBe('');
    expect(rulesBlock([{ id: 1, text: '  Une   consigne \n claire ' }])).toContain(
      '- Une consigne claire',
    );
  });
});

describe('rulesHash', () => {
  it('ignores order and changes with any text or id change', () => {
    expect(rulesHash(rules)).toBe(rulesHash([...rules].reverse()));
    expect(rulesHash(rules)).not.toBe(rulesHash([{ ...rules[0]!, text: 'Autre' }, rules[1]!]));
    expect(rulesHash(rules)).not.toBe(rulesHash([{ ...rules[0]!, id: 9 }, rules[1]!]));
    expect(rulesHash([])).toHaveLength(16);
  });
});

describe('parseRulesSnapshot', () => {
  it('reads a snapshot and tolerates old or broken values', () => {
    expect(parseRulesSnapshot(null)).toEqual([]);
    expect(parseRulesSnapshot('pas du json')).toEqual([]);
    expect(parseRulesSnapshot('{"a":1}')).toEqual([]);
    expect(
      parseRulesSnapshot(JSON.stringify([{ id: 2, text: 'B' }, { id: 'x' }, { id: 1, text: 'A' }])),
    ).toEqual([
      { id: 1, text: 'A' },
      { id: 2, text: 'B' },
    ]);
  });
});

describe('suggestionCount', () => {
  it('suggests at every step of 10 until that step is dismissed', () => {
    expect(suggestionCount(9, 0)).toBeNull();
    expect(suggestionCount(10, 0)).toBe(10);
    expect(suggestionCount(14, 0)).toBe(14);
    expect(suggestionCount(14, 10)).toBeNull();
    expect(suggestionCount(20, 10)).toBe(20);
    expect(suggestionCount(0, 0)).toBeNull();
  });
});

describe('cleanRuleText', () => {
  it('trims and caps the length', () => {
    expect(cleanRuleText('  a  b ')).toBe('a b');
    expect(cleanRuleText('x'.repeat(400))).toHaveLength(300);
  });
});

const feedback = (id: number, overrides: Partial<RejectFeedback> = {}): RejectFeedback => ({
  id,
  itemId: id * 10,
  searchId: 1,
  searchPrompt: 'Studios de répétition à Lyon',
  code: 'too_big',
  note: null,
  candidate: {
    name: `Studio ${id}`,
    city: 'Lyon',
    country: 'FR',
    entityType: 'studio',
    website: 'https://example.fr',
    fitScore: 72,
    aiReason: 'Loue des salles à l’heure',
  },
  createdAt: '2026-12-19T10:00:00.000Z',
  withdrawnAt: null,
  processedAt: null,
  ...overrides,
});

describe('learningPrompt', () => {
  it('lists the current rules with their state and the rejections with their reason', () => {
    const text = learningPrompt(
      [feedback(5, { note: 'Groupe national' }), feedback(6, { code: 'other' })],
      [
        { id: 1, text: 'Règle A', enabled: true },
        { id: 2, text: 'Règle B', enabled: false },
      ],
    );
    expect(text).toContain('[1] (enabled) Règle A');
    expect(text).toContain('[2] (disabled) Règle B');
    expect(text).toContain('[5] Raison : Trop grand ou chaîne');
    expect(text).toContain('Note : « Groupe national »');
    expect(text).toContain('[6] Raison : Autre');
    expect(text).toContain('Studio 5 (Lyon, FR) type studio');
  });

  it('says when there is no rule yet', () => {
    expect(learningPrompt([feedback(1)], [])).toContain('(none yet)');
  });
});

describe('normalizeProposal', () => {
  const existing = [
    { id: 1, text: 'Règle A' },
    { id: 2, text: 'Règle B' },
    { id: 3, text: 'Règle C' },
  ];
  const output = (rulesOut: RuleProposalOutput['rules']): RuleProposalOutput => ({
    summary: 'Résumé',
    rules: rulesOut,
  });
  const entry = (
    action: 'keep' | 'update' | 'new' | 'remove',
    ruleId: number | null,
    text: string,
    feedbackIds: number[] = [],
  ) => ({ action, ruleId, text, feedbackIds, why: 'Parce que' });

  it('keeps existing rules the AI forgot, in id order, then the new ones', () => {
    const changes = normalizeProposal(
      output([entry('new', null, 'Règle D', [10]), entry('update', 2, 'Règle B bis', [11])]),
      existing,
      [10, 11],
    );
    expect(changes.map((c) => [c.action, c.ruleId, c.text])).toEqual([
      ['keep', 1, 'Règle A'],
      ['update', 2, 'Règle B bis'],
      ['keep', 3, 'Règle C'],
      ['new', null, 'Règle D'],
    ]);
    expect(changes[1]!.previousText).toBe('Règle B');
  });

  it('turns an update without change into keep and a "new" on a known id into update', () => {
    const changes = normalizeProposal(
      output([entry('update', 1, 'Règle A'), entry('new', 2, 'Règle B reformulée')]),
      existing,
      [],
    );
    expect(changes.find((c) => c.ruleId === 1)!.action).toBe('keep');
    expect(changes.find((c) => c.ruleId === 2)!.action).toBe('update');
  });

  it('drops unknown ids for keep / remove, duplicates and empty texts', () => {
    const changes = normalizeProposal(
      output([
        entry('remove', 99, 'Inconnue'),
        entry('keep', 98, 'Inconnue'),
        entry('update', 97, 'Devient nouvelle'),
        entry('new', null, '  '),
        entry('new', null, 'Règle D'),
        entry('new', null, 'règle d'),
        entry('remove', 3, 'Règle C'),
        entry('keep', 3, 'Règle C'),
      ]),
      existing,
      [],
    );
    expect(changes.map((c) => [c.action, c.ruleId, c.text])).toEqual([
      ['keep', 1, 'Règle A'],
      ['keep', 2, 'Règle B'],
      ['remove', 3, 'Règle C'],
      ['new', null, 'Devient nouvelle'],
      ['new', null, 'Règle D'],
    ]);
  });

  it('only keeps feedback ids that were sent, rounded and sorted', () => {
    const changes = normalizeProposal(
      output([entry('new', null, 'Règle D', [12, 4.0, 4, 999])]),
      [],
      [4, 12],
    );
    expect(changes[0]!.feedbackIds).toEqual([4, 12]);
  });

  it('caps the number of rules', () => {
    const many = Array.from({ length: MAX_RULES + 5 }, (_, i) => entry('new', null, `Règle ${i}`));
    const changes = normalizeProposal(output(many), existing, []);
    expect(changes.filter((c) => c.action !== 'remove')).toHaveLength(MAX_RULES);
  });
});

describe('candidateSnapshot', () => {
  it('keeps what the history needs, with the AI reason or the discovery note', () => {
    const base = {
      name: 'Studio X',
      city: 'Lyon',
      country: 'FR',
      entityType: 'studio' as const,
      website: 'https://x.fr',
      fitScore: 40,
      fitReason: null,
      discoveryNote: 'Vu sur un annuaire',
    };
    expect(candidateSnapshot(base as never)).toEqual({
      name: 'Studio X',
      city: 'Lyon',
      country: 'FR',
      entityType: 'studio',
      website: 'https://x.fr',
      fitScore: 40,
      aiReason: 'Vu sur un annuaire',
    });
  });
});

describe('estimateLearningUsd', () => {
  it('grows with the prompt and stays a small amount', () => {
    const small = estimateLearningUsd({
      model: 'claude-sonnet-5-5',
      provider: 'claude',
      userPrompt: 'x'.repeat(1000),
      ruleCount: 2,
      feedbackCount: 10,
    });
    const large = estimateLearningUsd({
      model: 'claude-sonnet-5-5',
      provider: 'claude',
      userPrompt: 'x'.repeat(40_000),
      ruleCount: 10,
      feedbackCount: 150,
    });
    expect(small).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(small);
    expect(large).toBeLessThan(1);
  });
});
