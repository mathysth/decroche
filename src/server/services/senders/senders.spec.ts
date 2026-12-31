import { expect, it } from 'vitest';

import { ManualSender, mailtoUrl } from './manual.js';
import { SmtpSender } from './smtp.js';

it('mailtoUrl encode objet et corps (CRLF)', () => {
  expect(mailtoUrl({ to: 'a@b.fr', subject: 'Votre espace', body: 'Ligne 1\nLigne 2' })).toBe(
    'mailto:a@b.fr?subject=Votre%20espace&body=Ligne%201%0D%0ALigne%202',
  );
});

it('mailtoUrl garde la virgule entre plusieurs adresses', () => {
  expect(mailtoUrl({ to: 'a@b.fr, c+d@e.fr', subject: 'S', body: 'B' })).toBe(
    'mailto:a@b.fr,c%2Bd@e.fr?subject=S&body=B',
  );
});

it('ManualSender prépare un lien mailto sans rien envoyer', async () => {
  const sender = new ManualSender();
  expect(sender.automatic).toBe(false);
  await expect(sender.send({ leadId: 1, to: 'a@b.fr', subject: 'S', body: 'B' })).resolves.toEqual({
    mode: 'manual',
    mailtoUrl: 'mailto:a@b.fr?subject=S&body=B',
  });
});

it('SmtpSender en mode essai ne se connecte pas et ne déclare pas l’envoi automatique', async () => {
  const sender = new SmtpSender(
    { provider: 'google', address: 'a@b.fr', login: 'a@b.fr', displayName: 'A', password: 'x' },
    { dryRun: true },
  );
  expect(sender.automatic).toBe(false);
  const result = await sender.send({
    leadId: 1,
    to: 'c@d.fr',
    subject: 'S',
    body: 'B',
    messageId: '<m@b.fr>',
  });
  expect(result.mode).toBe('dry_run');
});
