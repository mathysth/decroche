import { describe, expect, it } from 'vitest';

import type { AssistantTurn } from '../shared/assistant.js';
import { pastMessages } from './answer.js';
import { actionsReport } from './prompt.js';

const turn = (values: Partial<AssistantTurn>): AssistantTurn => ({
  id: 1,
  question: 'Question',
  answer: 'Réponse',
  steps: [],
  actions: [],
  state: 'done',
  error: null,
  costUsd: 0,
  createdAt: '2026-12-28T10:00:00.000Z',
  ...values,
});

describe('mémoire de l’assistant', () => {
  it('redonne les échanges d’avant, sans celui qui est en cours', () => {
    expect(pastMessages([turn({}), turn({ state: 'running' })], 8)).toEqual([
      { role: 'user', content: 'Question' },
      { role: 'assistant', content: 'Réponse' },
    ]);
  });

  it('ne redonne que les dernières questions', () => {
    expect(pastMessages([turn({}), turn({ question: 'La dernière' })], 1)).toHaveLength(2);
  });

  it('remplit une réponse vide : l’API refuse un message sans texte', () => {
    expect(pastMessages([turn({ answer: ' ', state: 'stopped' })], 8)[1]?.content).toBe(
      '(réponse interrompue)',
    );
  });

  it('dit ce que les actions sont devenues', () => {
    const action = { type: 'add_note' as const, clientIds: [3], text: 'Rappeler' };
    const report = actionsReport(
      turn({ actions: [{ action, state: 'failed', outcome: 'Refus' }] }),
    );
    expect(report).toContain('a échoué (Refus)');
    expect(actionsReport(turn({}))).toBe('');
    expect(actionsReport(undefined)).toBe('');
  });
});
