import { describe, expect, it } from 'vitest';

import {
  emailContextOf,
  emailStepLabel,
  isWrittenForOtherContext,
  shouldWriteFirst,
} from './outbox.js';

const missed = { outcome: 'pas_de_reponse' } as const;
const spoken = { outcome: 'interesse' } as const;

describe('situation du prospect', () => {
  it('un appel sans réponse n’est pas un échange', () => {
    expect(emailContextOf({ journey: 'call_first', calls: [] })).toBe('first_contact');
    expect(emailContextOf({ journey: 'call_first', calls: [missed] })).toBe('first_contact');
    expect(emailContextOf({ journey: 'call_first', calls: [missed, spoken] })).toBe('after_call');
  });

  it('le choix fait sur la fiche l’emporte sur les appels notés', () => {
    expect(emailContextOf({ journey: 'email_first', calls: [spoken] })).toBe('first_contact');
    expect(emailContextOf({ journey: 'form_first', calls: [spoken] })).toBe('contact_form');
    expect(emailContextOf({ journey: 'email_requested', calls: [] })).toBe('email_requested');
  });

  it('nomme le premier message selon la situation', () => {
    const label = (journey: Parameters<typeof emailContextOf>[0]['journey']) =>
      emailStepLabel('email_after_call', { journey, calls: [spoken] });
    expect(label('call_first')).toBe('E-mail après l’appel');
    expect(label('email_requested')).toBe('E-mail après l’appel');
    expect(label('email_first')).toBe('Premier e-mail');
    expect(label('form_first')).toBe('Message du formulaire');
  });

  it('signale un texte rédigé pour une autre situation', () => {
    expect(isWrittenForOtherContext('after_call', 'first_contact')).toBe(true);
    expect(isWrittenForOtherContext('after_call', 'email_requested')).toBe(false);
    expect(isWrittenForOtherContext('first_contact', 'first_contact')).toBe(false);
    expect(isWrittenForOtherContext(null, 'first_contact')).toBe(true);
    expect(isWrittenForOtherContext(null, 'after_call')).toBe(false);
  });

  it('écrit avant d’appeler hors du parcours « Appeler d’abord »', () => {
    expect(shouldWriteFirst({ journey: 'call_first', role: 'a_appeler' })).toBe(false);
    expect(shouldWriteFirst({ journey: 'email_first', role: 'pas_de_reponse' })).toBe(true);
    expect(shouldWriteFirst({ journey: 'email_first', role: 'rappeler' })).toBe(false);
    expect(shouldWriteFirst({ journey: 'email_requested', role: 'rappeler' })).toBe(true);
    expect(shouldWriteFirst({ journey: 'email_first', role: 'pas_interesse' })).toBe(false);
  });
});
