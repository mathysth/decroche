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
  it('écrit en français par défaut et dans les pays francophones', () => {
    expect(textLanguage(null)).toBe('fr');
    expect(textLanguage('FR')).toBe('fr');
    expect(textLanguage('be')).toBe('fr');
    expect(textLanguage('CA')).toBe('fr');
  });

  it('écrit en anglais ailleurs', () => {
    expect(textLanguage('DE')).toBe('en');
    expect(textLanguage('US')).toBe('en');
  });
});

describe('propositions d’e-mails', () => {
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

  it('garde un objet sur une ligne pour chaque proposition', () => {
    const result = finalizeVariants({
      short: { subject: ' Votre  devis\nest prêt ', body: 'Bonjour' },
      warm: { subject: 'Bonjour', body: ' Un mot.\n' },
      benefit: { subject: 'Devis', body: 'Les devis en ligne' },
    });
    expect(result.short).toEqual({
      subject: 'Votre devis est prêt',
      body: 'Bonjour',
    });
    expect(result.warm.body).toBe('Un mot.');
  });

  it('décrit l’e-mail voulu et les e-mails déjà envoyés', () => {
    const message = emailVariantsUserMessage({
      kind: 'follow_up_2',
      record,
      language: 'fr',
      callNotes: [],
      context: 'after_call',
      previous: [{ kind: 'email_after_call', subject: 'Votre devis' }],
    });
    expect(message).toContain('Relance 2');
    expect(message).toContain(EMAIL_BRIEFS.follow_up_2);
    expect(message).toContain(`Longueur : ${EMAIL_MAX_WORDS.follow_up_2} mots au plus`);
    expect(message).toContain('« Votre devis »');
    expect(message).not.toContain('Notes des appels');
  });

  it('ne remercie pour un échange que si on s’est parlé', () => {
    const message = (context: EmailContext) =>
      emailVariantsUserMessage({
        kind: 'email_after_call',
        record,
        language: 'fr',
        callNotes: ['Répondeur'],
        previous: [],
        context,
      });
    expect(message('after_call')).toContain(EMAIL_BRIEFS.email_after_call);
    for (const context of ['email_requested', 'first_contact', 'contact_form'] as const)
      expect(message(context)).not.toContain(EMAIL_BRIEFS.email_after_call);
    expect(message('email_requested')).toContain(emailBrief('email_after_call', 'email_requested'));
    expect(message('first_contact')).toContain('On ne s’est jamais parlé');
    expect(message('contact_form')).toContain('formulaire de contact de son site');
    expect(message('first_contact')).toContain('Notes internes');
    expect(message('email_requested')).toContain('Notes des appels');
  });

  it('demande les trois tons dans le prompt', () => {
    expect(EMAIL_VARIANTS_PROMPT).toContain('short :');
    expect(EMAIL_VARIANTS_PROMPT).toContain('warm :');
    expect(EMAIL_VARIANTS_PROMPT).toContain('benefit :');
  });
});

describe('script d’appel', () => {
  it('interdit les ouvertures qui font raccrocher', () => {
    expect(CALL_SCRIPT_PROMPT).toContain('Comment allez-vous');
    expect(CALL_SCRIPT_PROMPT).toContain('exactement 2 variantes');
    expect(CALL_SCRIPT_PROMPT).toContain("C'est combien ?");
  });

  it('transmet la fiche et les notes des appels', () => {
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
      callNotes: ['Rappeler lundi'],
    });
    expect(message).toContain('Langue : fr');
    expect(message).toContain('"nom": "Studio Bleu"');
    expect(message).toContain('- Rappeler lundi');
    expect(callScriptUserMessage({ record, language: 'en', callNotes: [] })).not.toContain(
      'Notes des appels',
    );
  });
});
