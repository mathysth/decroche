import { describe, expect, it } from 'vitest';

import {
  classifyInbound,
  embeddedMessageIds,
  excerptOf,
  failedRecipient,
  isPermanentFailure,
  parseHeaderBlock,
  referencedIds,
  replyText,
  type InboundMessage,
} from './inbound.js';

function message(partial: Partial<InboundMessage>): InboundMessage {
  return {
    from: 'contact@studio.fr',
    subject: 'Re: Votre page Atelier Nord',
    text: 'Bonjour, oui ça m’intéresse.',
    headers: {},
    raw: '',
    inReplyTo: null,
    references: [],
    ...partial,
  };
}

describe('classement des messages reçus', () => {
  it('reconnaît une réponse', () => {
    expect(classifyInbound(message({}))).toBe('reply');
  });

  it('reconnaît « stop » et la désinscription', () => {
    expect(classifyInbound(message({ text: 'STOP\n\nLe lun. 21 déc. a écrit :\n> Bonjour' }))).toBe(
      'unsubscribe',
    );
    expect(classifyInbound(message({ subject: 'unsubscribe', text: '' }))).toBe('unsubscribe');
    expect(classifyInbound(message({ text: 'Merci de ne plus me contacter.' }))).toBe(
      'unsubscribe',
    );
    // « stop » cité plus bas dans une vraie réponse ne compte pas
    expect(
      classifyInbound(
        message({
          text: 'Bonjour, on en parle jeudi ? Je ne veux pas que ça s’arrête là, stop ou encore.',
        }),
      ),
    ).toBe('reply');
  });

  it('reconnaît une réponse automatique', () => {
    expect(classifyInbound(message({ headers: { 'auto-submitted': 'auto-replied' } }))).toBe(
      'auto_reply',
    );
    expect(classifyInbound(message({ subject: 'Réponse automatique : absent' }))).toBe(
      'auto_reply',
    );
  });

  it('reconnaît un rebond et l’adresse refusée', () => {
    const raw = [
      'From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>',
      'Content-Type: multipart/report; report-type=delivery-status; boundary="x"',
      '',
      '--x',
      'Content-Type: message/delivery-status',
      '',
      'Final-Recipient: rfc822; Contact@Studio-Disparu.fr',
      'Action: failed',
      'Status: 5.1.1',
      '',
      '--x',
      'Message-ID: <abc@atelier-nord.fr>',
    ].join('\r\n');
    const bounce = message({
      from: 'mailer-daemon@googlemail.com',
      subject: 'Delivery Status Notification (Failure)',
      headers: parseHeaderBlock(raw),
      raw,
    });
    expect(classifyInbound(bounce)).toBe('bounce');
    expect(failedRecipient(bounce)).toBe('contact@studio-disparu.fr');
    expect(isPermanentFailure(raw)).toBe(true);
    expect(isPermanentFailure('Action: delayed\nStatus: 4.4.1')).toBe(false);
    expect(embeddedMessageIds(raw)).toEqual(['<abc@atelier-nord.fr>']);
  });

  it('lit X-Failed-Recipients', () => {
    expect(failedRecipient({ headers: { 'x-failed-recipients': 'a@b.fr' }, raw: '' })).toBe(
      'a@b.fr',
    );
  });
});

describe('texte d’une réponse', () => {
  it('retire la citation (français et anglais) et la signature mobile', () => {
    expect(
      replyText(
        'Oui, appelez-moi demain.\n\nLe lun. 21 déc. 2026 à 10:02, Jeanne a écrit :\n> Bonjour',
      ),
    ).toBe('Oui, appelez-moi demain.');
    expect(
      replyText('Sounds good.\nSent from my iPhone\n\nOn Mon, Dec 21 Jeanne wrote:\n> Hi'),
    ).toBe('Sounds good.');
  });

  it('coupe l’extrait à 300 caractères sur une ligne', () => {
    expect(excerptOf('a\n  b')).toBe('a b');
    expect(excerptOf('x'.repeat(400))).toHaveLength(300);
  });
});

describe('fil de discussion', () => {
  it('lit In-Reply-To et References', () => {
    expect(referencedIds({ inReplyTo: '<A@x.fr>', references: ['<a@x.fr>', '<b@x.fr>'] })).toEqual([
      '<a@x.fr>',
      '<b@x.fr>',
    ]);
  });

  it('lit les en-têtes repliés', () => {
    expect(parseHeaderBlock('Subject: a\r\n b\r\nX-One: 1\r\n\r\nbody')).toEqual({
      subject: 'a b',
      'x-one': '1',
    });
  });
});
