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
  { id: 3, text: 'Reject music schools that do not rent out rooms' },
  { id: 1, text: 'Lower the score of chains' },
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
    expect(prompt.indexOf('Lower the score')).toBeLessThan(prompt.indexOf('Reject music schools'));
    // Same instructions in another order: same text (stable prompt cache)
    expect(withLearnedRules('SYSTEM', [...rules].reverse())).toBe(prompt);
  });

  it('drops empty rules and collapses whitespace', () => {
    expect(rulesBlock([{ id: 1, text: '   ' }])).toBe('');
    expect(rulesBlock([{ id: 1, text: '  A   clear \n rule' }])).toContain('- A clear rule');
  });
});

describe('rulesHash', () => {
  it('ignores order and changes with any text or id change', () => {
    expect(rulesHash(rules)).toBe(rulesHash([...rules].reverse()));
    expect(rulesHash(rules)).not.toBe(rulesHash([{ ...rules[0]!, text: 'Other' }, rules[1]!]));
    expect(rulesHash(rules)).not.toBe(rulesHash([{ ...rules[0]!, id: 9 }, rules[1]!]));
    expect(rulesHash([])).toHaveLength(16);
  });
});

describe('parseRulesSnapshot', () => {
  it('reads a snapshot and tolerates old or broken values', () => {
    expect(parseRulesSnapshot(null)).toEqual([]);
    expect(parseRulesSnapshot('not json')).toEqual([]);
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
  searchPrompt: 'Rehearsal studios in Lyon',
  code: 'too_big',
  note: null,
  candidate: {
    name: `Studio ${id}`,
    city: 'Lyon',
    country: 'FR',
    entityType: 'studio',
    website: 'https://example.fr',
    fitScore: 72,
    aiReason: 'Rents rooms by the hour',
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
        { id: 1, text: 'Rule A', enabled: true },
        { id: 2, text: 'Rule B', enabled: false },
      ],
    );
    expect(text).toContain('[1] (enabled) Rule A');
    expect(text).toContain('[2] (disabled) Rule B');
    expect(text).toContain('[5] Reason: Too big or a chain');
    expect(text).toContain('Note: “Groupe national”');
    expect(text).toContain('[6] Reason: Other');
    expect(text).toContain('Studio 5 (Lyon, FR) type studio');
  });

  it('says when there is no rule yet', () => {
    expect(learningPrompt([feedback(1)], [])).toContain('(none yet)');
  });
});

describe('normalizeProposal', () => {
  const existing = [
    { id: 1, text: 'Rule A' },
    { id: 2, text: 'Rule B' },
    { id: 3, text: 'Rule C' },
  ];
  const output = (rulesOut: RuleProposalOutput['rules']): RuleProposalOutput => ({
    summary: 'Summary',
    rules: rulesOut,
  });
  const entry = (
    action: 'keep' | 'update' | 'new' | 'remove',
    ruleId: number | null,
    text: string,
    feedbackIds: number[] = [],
  ) => ({ action, ruleId, text, feedbackIds, why: 'Because' });

  it('keeps existing rules the AI forgot, in id order, then the new ones', () => {
    const changes = normalizeProposal(
      output([
        entry('new', null, 'Rule D', [10]),
        entry('update', 2, 'Rule B, second version', [11]),
      ]),
      existing,
      [10, 11],
    );
    expect(changes.map((c) => [c.action, c.ruleId, c.text])).toEqual([
      ['keep', 1, 'Rule A'],
      ['update', 2, 'Rule B, second version'],
      ['keep', 3, 'Rule C'],
      ['new', null, 'Rule D'],
    ]);
    expect(changes[1]!.previousText).toBe('Rule B');
  });

  it('turns an update without change into keep and a "new" on a known id into update', () => {
    const changes = normalizeProposal(
      output([entry('update', 1, 'Rule A'), entry('new', 2, 'Rule B reworded')]),
      existing,
      [],
    );
    expect(changes.find((c) => c.ruleId === 1)!.action).toBe('keep');
    expect(changes.find((c) => c.ruleId === 2)!.action).toBe('update');
  });

  it('drops unknown ids for keep / remove, duplicates and empty texts', () => {
    const changes = normalizeProposal(
      output([
        entry('remove', 99, 'Unknown'),
        entry('keep', 98, 'Unknown'),
        entry('update', 97, 'Becomes new'),
        entry('new', null, '  '),
        entry('new', null, 'Rule D'),
        entry('new', null, 'rule d'),
        entry('remove', 3, 'Rule C'),
        entry('keep', 3, 'Rule C'),
      ]),
      existing,
      [],
    );
    expect(changes.map((c) => [c.action, c.ruleId, c.text])).toEqual([
      ['keep', 1, 'Rule A'],
      ['keep', 2, 'Rule B'],
      ['remove', 3, 'Rule C'],
      ['new', null, 'Becomes new'],
      ['new', null, 'Rule D'],
    ]);
  });

  it('only keeps feedback ids that were sent, rounded and sorted', () => {
    const changes = normalizeProposal(
      output([entry('new', null, 'Rule D', [12, 4.0, 4, 999])]),
      [],
      [4, 12],
    );
    expect(changes[0]!.feedbackIds).toEqual([4, 12]);
  });

  it('caps the number of rules', () => {
    const many = Array.from({ length: MAX_RULES + 5 }, (_, i) => entry('new', null, `Rule ${i}`));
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
      discoveryNote: 'Seen in a directory',
    };
    expect(candidateSnapshot(base as never)).toEqual({
      name: 'Studio X',
      city: 'Lyon',
      country: 'FR',
      entityType: 'studio',
      website: 'https://x.fr',
      fitScore: 40,
      aiReason: 'Seen in a directory',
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
