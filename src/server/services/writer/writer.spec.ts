import { describe, expect, it } from 'vitest';

import type { EmailContext } from '../../../shared/outbox.js';
import type { LeadRecord } from '../../../shared/types.js';
import { textLanguage } from './language.js';
import {
  CALL_SCRIPT_PROMPT,
  callScriptUserMessage,
  EMAIL_BRIEFS,
  EMAIL_MAX_WORDS,
  EMAIL_VARIANTS_PROMPT,
  emailBrief,
  emailVariantsUserMessage,
  finalizeVariants,
} from './prompts.js';

describe('textLanguage', () => {
  it('uses the team’s language by default, and French in French-speaking countries', () => {
    expect(textLanguage(null, 'fr')).toBe('fr');
    expect(textLanguage(null, 'en')).toBe('en');
    expect(textLanguage('FR', 'en')).toBe('fr');
    expect(textLanguage('be', 'en')).toBe('fr');
    expect(textLanguage('CA', 'en')).toBe('fr');
  });

  it('writes in English elsewhere', () => {
    expect(textLanguage('DE', 'fr')).toBe('en');
    expect(textLanguage('US', 'fr')).toBe('en');
  });
});

describe('email suggestions', () => {
  const record: LeadRecord = {
    activity: 'venue',
    name: 'La Halle',
    description: null,
    address: null,
    city: 'Nantes',
    country: 'FR',
    phones: [],
    emails: [],
    contactName: null,
    siret: null,
    legalName: null,
    instagram: null,
    website: null,
    rooms: [],
    openingHours: [],
    studioPhotoUrls: [],
    confidence: 1,
    notes: [],
  };

  it('keeps a one-line subject for each suggestion', () => {
    const result = finalizeVariants({
      short: { subject: ' Your  quote\nis ready ', body: 'Hello' },
      warm: { subject: 'Hello', body: ' A word.\n' },
      benefit: { subject: 'Quote', body: 'Quotes online' },
    });
    expect(result.short).toEqual({
      subject: 'Your quote is ready',
      body: 'Hello',
    });
    expect(result.warm.body).toBe('A word.');
  });

  it('describes the wanted email and the emails already sent', () => {
    const message = emailVariantsUserMessage({
      kind: 'follow_up_2',
      record,
      language: 'fr',
      callNotes: [],
      context: 'after_call',
      previous: [{ kind: 'email_after_call', subject: 'Your quote' }],
    });
    expect(message).toContain('Follow-up 2');
    expect(message).toContain(EMAIL_BRIEFS.follow_up_2);
    expect(message).toContain(`Length: ${EMAIL_MAX_WORDS.follow_up_2} words at most`);
    expect(message).toContain('“Your quote”');
    expect(message).not.toContain('Call notes');
  });

  it('only thanks for a conversation if we have spoken', () => {
    const message = (context: EmailContext) =>
      emailVariantsUserMessage({
        kind: 'email_after_call',
        record,
        language: 'fr',
        callNotes: ['Voicemail'],
        previous: [],
        context,
      });
    expect(message('after_call')).toContain(EMAIL_BRIEFS.email_after_call);
    for (const context of ['email_requested', 'first_contact', 'contact_form'] as const)
      expect(message(context)).not.toContain(EMAIL_BRIEFS.email_after_call);
    expect(message('email_requested')).toContain(emailBrief('email_after_call', 'email_requested'));
    expect(message('first_contact')).toContain('We have never spoken');
    expect(message('contact_form')).toContain('contact form on their website');
    expect(message('first_contact')).toContain('Notes internes');
    expect(message('email_requested')).toContain('Call notes');
  });

  it('asks for the three tones in the prompt', () => {
    expect(EMAIL_VARIANTS_PROMPT).toContain('short :');
    expect(EMAIL_VARIANTS_PROMPT).toContain('warm :');
    expect(EMAIL_VARIANTS_PROMPT).toContain('benefit :');
  });
});

describe('call script', () => {
  it('forbids openings that make people hang up', () => {
    expect(CALL_SCRIPT_PROMPT).toContain('How are you');
    expect(CALL_SCRIPT_PROMPT).toContain('exactement 2 variantes');
    expect(CALL_SCRIPT_PROMPT).toContain('How much is it?');
  });

  it('passes on the record and the call notes', () => {
    const record = {
      activity: 'studio',
      name: 'Studio Bleu',
      description: null,
      address: null,
      city: 'Lyon',
      country: 'FR',
      phones: [],
      emails: [],
      contactName: null,
      siret: null,
      legalName: null,
      instagram: null,
      website: null,
      rooms: [],
      openingHours: [],
      studioPhotoUrls: [],
      confidence: 1,
      notes: [],
    } satisfies LeadRecord;
    const message = callScriptUserMessage({
      record,
      language: 'fr',
      callNotes: ['Call back on Monday'],
    });
    expect(message).toContain('Language: fr');
    expect(message).toContain('"nom": "Studio Bleu"');
    expect(message).toContain('- Call back on Monday');
    expect(callScriptUserMessage({ record, language: 'en', callNotes: [] })).not.toContain(
      'Call notes',
    );
  });
});
