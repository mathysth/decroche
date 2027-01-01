import { expect, it } from 'vitest';

import { ManualSender, mailtoUrl } from './manual.js';
import { SmtpSender } from './smtp.js';

it('mailtoUrl encodes the subject and the body (CRLF)', () => {
  expect(mailtoUrl({ to: 'a@b.fr', subject: 'Your space', body: 'Line 1\nLine 2' })).toBe(
    'mailto:a@b.fr?subject=Your%20space&body=Line%201%0D%0ALine%202',
  );
});

it('mailtoUrl keeps the comma between several addresses', () => {
  expect(mailtoUrl({ to: 'a@b.fr, c+d@e.fr', subject: 'S', body: 'B' })).toBe(
    'mailto:a@b.fr,c%2Bd@e.fr?subject=S&body=B',
  );
});

it('ManualSender prepares a mailto link without sending anything', async () => {
  const sender = new ManualSender();
  expect(sender.automatic).toBe(false);
  await expect(sender.send({ leadId: 1, to: 'a@b.fr', subject: 'S', body: 'B' })).resolves.toEqual({
    mode: 'manual',
    mailtoUrl: 'mailto:a@b.fr?subject=S&body=B',
  });
});

it('SmtpSender in test mode does not connect and does not report automatic sending', async () => {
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
