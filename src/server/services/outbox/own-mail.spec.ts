/** A mailbox only opens for its owner; only SMTP and IMAP are simulated */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.ALLOWED_HOSTS = 'localhost,crm.exemple.fr';
  process.env.MAILBOX_ENCRYPTION_KEY = 'a'.repeat(64);
});

import type { CurrentUser } from '../../../shared/accounts.js';
import { db } from '../../db/index.js';
import { inboundEmails, mailboxes, sentEmails, users } from '../../db/schema/index.js';
import { runAsUser } from '../accounts/context.js';
import { createAccount } from '../accounts/index.js';
import { SmtpSender } from '../senders/smtp.js';
import { addAlias, addMailbox, editMailbox } from './mailboxes.js';
import { inOwnMailbox, ownMailboxes, sendOwnReply } from './own-mail.js';
import { handleMessage } from './poller.js';
import { getMailboxRow } from './store.js';
import { openLog, opensByMessageId, recordOpen } from './tracking.js';

const send = vi.spyOn(SmtpSender.prototype, 'send');
async function account(email: string): Promise<CurrentUser> {
  const { account: made } = await createAccount({
    name: email,
    email,
    role: 'admin',
    password: 'un-mot-de-passe-long',
  });
  return made;
}

let owner: CurrentUser;
let other: CurrentUser;
let box: number;
let alias: number;
beforeEach(async () => {
  for (const table of [inboundEmails, sentEmails, mailboxes, users]) db().delete(table).run();
  owner = await account('moi@exemple.fr');
  other = await account('other@exemple.fr');
  box = runAsUser(owner, () =>
    addMailbox({
      provider: 'google',
      address: 'moi@exemple.fr',
      login: null,
      displayName: 'Me',
      appPassword: 'abcdefgh',
      dailyCap: 20,
    }),
  );
  // Added by another administrator, the alias still belongs to whoever owns the mailbox
  alias = runAsUser(other, () => addAlias(box, { address: 'hello@exemple.fr', displayName: 'B' }));
  send.mockReset();
  send.mockResolvedValue({ mode: 'sent', providerMessageId: 'x', sentAt: '2027-01-12T09:00:00Z' });
});

const reply = (from: number) =>
  sendOwnReply({
    from,
    to: 'lea@atelier.fr',
    subject: 'Re: Quote',
    body: 'Thanks',
    inReplyTo: '<b@x>',
    references: ['<a@x>'],
    track: true,
    quote: { intro: 'Léa wrote:', text: 'Hello\n<b>Voici</b>' },
  });

describe('your own mailbox', () => {
  it('is listed with its aliases, for its owner only', () => {
    const mine = runAsUser(owner, ownMailboxes);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: box, address: 'moi@exemple.fr' });
    expect(mine[0]!.addresses.map(({ id }) => id)).toEqual([box, alias]);
    expect(runAsUser(other, ownMailboxes)).toEqual([]);
    expect(ownMailboxes()).toEqual([]);
  });

  it('refuses another administrator', async () => {
    const run = vi.fn();
    await expect(runAsUser(other, () => inOwnMailbox(box, 'inbox', run))).rejects.toThrow(
      'Mailbox not found',
    );
    await expect(runAsUser(other, () => reply(alias))).rejects.toThrow('Mailbox not found');
    expect(run).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('replies in the thread, with the original message without its HTML', async () => {
    await runAsUser(owner, () => reply(alias));
    const [email] = send.mock.calls[0]!;
    expect(email).toMatchObject({ inReplyTo: '<b@x>', references: ['<a@x>', '<b@x>'] });
    expect(email.body).toContain('> Hello\n> <b>Voici</b>');
    expect(email.html).toContain('&lt;b&gt;Voici&lt;/b&gt;');
  });

  it('knows whether their reply was opened, until someone replies to them', async () => {
    await runAsUser(owner, () => reply(alias));
    const [email] = send.mock.calls[0]!;
    const token = /\/i\/([\w-]+)\.gif/.exec(email.html!)![1]!;
    const opens = () => opensByMessageId([email.messageId!]).get(email.messageId!);
    expect(opens()).toMatchObject({ opens: 0, openedAt: null });
    recordOpen(token, 'Mozilla/5.0 (Macintosh)', new Date('2027-01-12T09:05:00Z'));
    expect(opens()).toMatchObject({ opens: 1 });
    expect(openLog(email.messageId!)).toEqual(['2027-01-12T09:05:00.000Z']);
    // Their reply is not attached to any client: it counts, but nothing moves forward
    const source = `From: lea@atelier.fr\r\nIn-Reply-To: ${email.messageId}\r\n\r\nOui\r\n`;
    const { kind } = await handleMessage(getMailboxRow(box)!, '1', 1, Buffer.from(source));
    expect(kind).toBe('ignored');
    db().update(inboundEmails).set({ created_at: '2027-01-12T10:00:00.000Z' }).run();
    recordOpen(token, 'Mozilla/5.0 (Macintosh)', new Date('2027-01-12T11:00:00Z'));
    expect(opens()).toMatchObject({ opens: 1 });
  });

  it('refused by the server: nothing is tracked', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('refused'), { responseCode: 550 }));
    await expect(runAsUser(owner, () => reply(alias))).rejects.toThrow('didn’t go out');
    expect(db().select().from(sentEmails).all()).toEqual([]);
  });

  it('paused: can still be read, no longer writes', async () => {
    editMailbox(alias, { active: false });
    expect(runAsUser(owner, ownMailboxes)[0]!.addresses.map(({ id }) => id)).toEqual([box]);
    await expect(runAsUser(owner, () => reply(alias))).rejects.toThrow('no longer active');
  });
});
