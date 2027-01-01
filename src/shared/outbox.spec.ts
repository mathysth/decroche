import { describe, expect, it } from 'vitest';

import {
  emailContextOf,
  emailStepLabel,
  isWrittenForOtherContext,
  shouldWriteFirst,
} from './outbox.js';

const missed = { outcome: 'no_answer' } as const;
const spoken = { outcome: 'interested' } as const;

describe('the prospect’s situation', () => {
  it('an unanswered call isn’t an exchange', () => {
    expect(emailContextOf({ journey: 'call_first', calls: [] })).toBe('first_contact');
    expect(emailContextOf({ journey: 'call_first', calls: [missed] })).toBe('first_contact');
    expect(emailContextOf({ journey: 'call_first', calls: [missed, spoken] })).toBe('after_call');
  });

  it('the choice made on the record wins over the logged calls', () => {
    expect(emailContextOf({ journey: 'email_first', calls: [spoken] })).toBe('first_contact');
    expect(emailContextOf({ journey: 'form_first', calls: [spoken] })).toBe('contact_form');
    expect(emailContextOf({ journey: 'email_requested', calls: [] })).toBe('email_requested');
  });

  it('names the first message according to the situation', () => {
    const label = (journey: Parameters<typeof emailContextOf>[0]['journey']) =>
      emailStepLabel('email_after_call', { journey, calls: [spoken] });
    expect(label('call_first')).toBe('Email after the call');
    expect(label('email_requested')).toBe('Email after the call');
    expect(label('email_first')).toBe('Premier e-mail');
    expect(label('form_first')).toBe('Contact form message');
  });

  it('flags a text written for another situation', () => {
    expect(isWrittenForOtherContext('after_call', 'first_contact')).toBe(true);
    expect(isWrittenForOtherContext('after_call', 'email_requested')).toBe(false);
    expect(isWrittenForOtherContext('first_contact', 'first_contact')).toBe(false);
    expect(isWrittenForOtherContext(null, 'first_contact')).toBe(true);
    expect(isWrittenForOtherContext(null, 'after_call')).toBe(false);
  });

  it('writes before calling outside the “Call first” journey', () => {
    expect(shouldWriteFirst({ journey: 'call_first', role: 'to_call' })).toBe(false);
    expect(shouldWriteFirst({ journey: 'email_first', role: 'no_answer' })).toBe(true);
    expect(shouldWriteFirst({ journey: 'email_first', role: 'call_back' })).toBe(false);
    expect(shouldWriteFirst({ journey: 'email_requested', role: 'call_back' })).toBe(true);
    expect(shouldWriteFirst({ journey: 'email_first', role: 'not_interested' })).toBe(false);
  });
});
