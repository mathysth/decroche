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
  subject: 'Your Atelier Nord page is ready',
  body: 'Hello,\n\nYour page: https://atelier-nord.fr/devis/abc.\n\nJeanne, Atelier Nord',
  firstSubject: null,
  language: 'fr' as const,
  image: null,
  from: { address: 'jeanne@atelier-nord.fr', displayName: 'Jeanne · Atelier Nord' },
  to: 'contact@studio.fr',
  messageId: '<m1@atelier-nord.fr>',
  previousMessageIds: [],
};

describe('formatting of sent emails', () => {
  it('adds the “stop” line, List-Unsubscribe as mailto, with no pixel or rewritten link', () => {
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

  it('slips a module’s image into the first email only', () => {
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

  it('sends follow-ups in the same thread', () => {
    const email = composeEmail({
      ...base,
      step: 'follow_up_2',
      subject: 'Another subject',
      firstSubject: 'Re: Your Atelier Nord page is ready',
      previousMessageIds: ['<m1@x>', '<m2@x>'],
    });
    expect(email.subject).toBe('Re: Your Atelier Nord page is ready');
    expect(email.inReplyTo).toBe('<m2@x>');
    expect(email.references).toEqual(['<m1@x>', '<m2@x>']);
  });

  it('escapes the HTML in the text', () => {
    expect(textToHtml('<b>a</b>')).toContain('&lt;b&gt;');
    expect(threadSubject('email_after_call', 'Subject', null)).toBe('Subject');
    expect(listUnsubscribe('a@b.fr')).toBe('<mailto:a@b.fr?subject=unsubscribe>');
  });

  it('puts the signature after the message and before the “stop” line', () => {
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

describe('text of a received message', () => {
  it('comes from the HTML when there is nothing else, without its styles', () => {
    const html =
      '<style>p{color:red}</style><p>That’s fine</p><img src="data:image/png;base64,AA">';
    expect(receivedText({ html })).toBe('That’s fine');
    expect(receivedText({ text: 'Yes', html })).toBe('Yes');
    expect(receivedText({ html: false })).toBeNull();
  });
});
