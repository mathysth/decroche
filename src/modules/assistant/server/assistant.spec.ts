import { describe, expect, it } from 'vitest';

import type { AssistantTurn } from '../shared/assistant.js';
import { pastMessages } from './answer.js';
import { actionsReport } from './prompt.js';

const turn = (values: Partial<AssistantTurn>): AssistantTurn => ({
  id: 1,
  question: 'Question',
  answer: 'Answer',
  steps: [],
  actions: [],
  state: 'done',
  error: null,
  costUsd: 0,
  createdAt: '2026-12-28T10:00:00.000Z',
  ...values,
});

describe('assistant memory', () => {
  it('gives back the earlier exchanges, without the one in progress', () => {
    expect(pastMessages([turn({}), turn({ state: 'running' })], 8)).toEqual([
      { role: 'user', content: 'Question' },
      { role: 'assistant', content: 'Answer' },
    ]);
  });

  it('gives back only the latest questions', () => {
    expect(pastMessages([turn({}), turn({ question: 'The last one' })], 1)).toHaveLength(2);
  });

  it('fills in an empty answer: the API refuses a message without text', () => {
    expect(pastMessages([turn({ answer: ' ', state: 'stopped' })], 8)[1]?.content).toBe(
      '(answer interrupted)',
    );
  });

  it('says what became of the actions', () => {
    const action = { type: 'add_note' as const, clientIds: [3], text: 'Call back' };
    const report = actionsReport(
      turn({ actions: [{ action, state: 'failed', outcome: 'Refused' }] }),
    );
    expect(report).toContain('failed (Refused)');
    expect(actionsReport(turn({}))).toBe('');
    expect(actionsReport(undefined)).toBe('');
  });
});
