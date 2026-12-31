import { describe, expect, it } from 'vitest';

import {
  composeEmail,
  listUnsubscribe,
  receivedText,
  textToHtml,
  threadSubject,
} from './message.js';
import { STOP_FOOTER } from '../../../shared/email-tracking.js';

const base = {
  subject: 'Votre page Atelier Nord est prête',
  body: 'Bonjour,\n\nVotre page : https://atelier-nord.fr/devis/abc.\n\nJeanne, Atelier Nord',
  firstSubject: null,
  language: 'fr' as const,
  image: null,
  from: { address: 'jeanne@atelier-nord.fr', displayName: 'Jeanne · Atelier Nord' },
  to: 'contact@studio.fr',
  messageId: '<m1@atelier-nord.fr>',
  previousMessageIds: [],
};

describe('mise en forme des e-mails envoyés', () => {
  it('ajoute la ligne « stop », List-Unsubscribe en mailto, sans pixel ni lien réécrit', () => {
    const email = composeEmail({ ...base, step: 'email_after_call' });
    expect(email.text).toContain(STOP_FOOTER.fr);
    expect(email.html).toContain('Répondez « stop »');
    expect(email.headers['List-Unsubscribe']).toBe(
      '<mailto:jeanne@atelier-nord.fr?subject=unsubscribe>',
    );
    expect(email.html).toContain('href="https://atelier-nord.fr/devis/abc"');
    expect(email.html).not.toMatch(/<img/);
    expect(email.inReplyTo).toBeNull();
  });

  it('glisse l’image d’un module dans le premier e-mail seulement', () => {
    const image = {
      url: 'https://s3/x.gif',
      width: 600,
      height: 450,
      linkUrl: 'https://book/s/x',
      alt: { fr: 'Votre page', en: 'Your page' },
    };
    expect(composeEmail({ ...base, step: 'email_after_call', image }).html).toContain(
      '<img src="https://s3/x.gif"',
    );
    expect(composeEmail({ ...base, step: 'follow_up', image }).html).not.toContain('<img');
  });

  it('envoie les relances dans le même fil', () => {
    const email = composeEmail({
      ...base,
      step: 'follow_up_2',
      subject: 'Autre objet',
      firstSubject: 'Re: Votre page Atelier Nord est prête',
      previousMessageIds: ['<m1@x>', '<m2@x>'],
    });
    expect(email.subject).toBe('Re: Votre page Atelier Nord est prête');
    expect(email.inReplyTo).toBe('<m2@x>');
    expect(email.references).toEqual(['<m1@x>', '<m2@x>']);
  });

  it('échappe le HTML du texte', () => {
    expect(textToHtml('<b>a</b>')).toContain('&lt;b&gt;');
    expect(threadSubject('email_after_call', 'Objet', null)).toBe('Objet');
    expect(listUnsubscribe('a@b.fr')).toBe('<mailto:a@b.fr?subject=unsubscribe>');
  });

  it('met la signature après le message et avant la ligne « stop »', () => {
    const signature =
      '<table><tr><td><b>Camille</b></td></tr><tr><td>Tel&nbsp;: 01 &amp; 02</td></tr></table>';
    const { html, text } = composeEmail({ ...base, step: 'free', signature });
    expect(html.indexOf(signature)).toBeGreaterThan(html.indexOf('</p>'));
    expect(html.indexOf(signature)).toBeLessThan(html.lastIndexOf('<p style="margin:18px'));
    expect(text).toContain('\n\nCamille\nTel : 01 & 02\n\n--\n');
    expect(composeEmail({ ...base, step: 'free', signature: ' ' }).text).toBe(
      composeEmail({ ...base, step: 'free' }).text,
    );
  });
});

describe('texte d’un message reçu', () => {
  it('vient du HTML quand il n’y a rien d’autre, sans ses styles', () => {
    const html = '<style>p{color:red}</style><p>D’accord</p><img src="data:image/png;base64,AA">';
    expect(receivedText({ html })).toBe('D’accord');
    expect(receivedText({ text: 'Oui', html })).toBe('Oui');
    expect(receivedText({ html: false })).toBeNull();
  });
});
