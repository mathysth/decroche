/** Une boîte ne s'ouvre qu'à son propriétaire ; seuls le SMTP et l'IMAP sont simulés */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-own-mail-'));
  process.env.ALLOWED_HOSTS = 'localhost,crm.exemple.fr';
  process.env.MAILBOX_ENCRYPTION_KEY = 'a'.repeat(64);
});

import type { CurrentUser } from '../../../shared/accounts.js';
import { db } from '../../db/index.js';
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
  db().exec(
    'DELETE FROM inbound_emails; DELETE FROM sent_emails; DELETE FROM mailboxes; DELETE FROM users;',
  );
  owner = await account('moi@exemple.fr');
  other = await account('autre@exemple.fr');
  box = runAsUser(owner, () =>
    addMailbox({
      provider: 'google',
      address: 'moi@exemple.fr',
      login: null,
      displayName: 'Moi',
      appPassword: 'abcdefgh',
      dailyCap: 20,
    }),
  );
  // Ajouté par un autre administrateur, l'alias reste à qui est la boîte
  alias = runAsUser(other, () =>
    addAlias(box, { address: 'bonjour@exemple.fr', displayName: 'B' }),
  );
  send.mockReset();
  send.mockResolvedValue({ mode: 'sent', providerMessageId: 'x', sentAt: '2027-01-12T09:00:00Z' });
});

const reply = (from: number) =>
  sendOwnReply({
    from,
    to: 'lea@atelier.fr',
    subject: 'Re: Devis',
    body: 'Merci',
    inReplyTo: '<b@x>',
    references: ['<a@x>'],
    track: true,
    quote: { intro: 'Léa a écrit :', text: 'Bonjour\n<b>Voici</b>' },
  });

describe('sa propre boîte', () => {
  it('se liste avec ses alias, pour son propriétaire seulement', () => {
    const mine = runAsUser(owner, ownMailboxes);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: box, address: 'moi@exemple.fr' });
    expect(mine[0]!.addresses.map(({ id }) => id)).toEqual([box, alias]);
    expect(runAsUser(other, ownMailboxes)).toEqual([]);
    expect(ownMailboxes()).toEqual([]);
  });

  it('refuse un autre administrateur', async () => {
    const run = vi.fn();
    await expect(runAsUser(other, () => inOwnMailbox(box, 'inbox', run))).rejects.toThrow(
      'Boîte introuvable',
    );
    await expect(runAsUser(other, () => reply(alias))).rejects.toThrow('Boîte introuvable');
    expect(run).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('répond dans le fil, avec le message d’origine sans son HTML', async () => {
    await runAsUser(owner, () => reply(alias));
    const [email] = send.mock.calls[0]!;
    expect(email).toMatchObject({ inReplyTo: '<b@x>', references: ['<a@x>', '<b@x>'] });
    expect(email.body).toContain('> Bonjour\n> <b>Voici</b>');
    expect(email.html).toContain('&lt;b&gt;Voici&lt;/b&gt;');
  });

  it('sait si sa réponse a été ouverte, jusqu’à ce qu’on lui réponde', async () => {
    await runAsUser(owner, () => reply(alias));
    const [email] = send.mock.calls[0]!;
    const token = /\/i\/([\w-]+)\.gif/.exec(email.html!)![1]!;
    const opens = () => opensByMessageId([email.messageId!]).get(email.messageId!);
    expect(opens()).toMatchObject({ opens: 0, openedAt: null });
    recordOpen(token, 'Mozilla/5.0 (Macintosh)', new Date('2027-01-12T09:05:00Z'));
    expect(opens()).toMatchObject({ opens: 1 });
    expect(openLog(email.messageId!)).toEqual(['2027-01-12T09:05:00.000Z']);
    // Sa réponse ne se rattache à aucun client
    const source = `From: lea@atelier.fr\r\nIn-Reply-To: ${email.messageId}\r\n\r\nOui\r\n`;
    const { kind } = await handleMessage(getMailboxRow(box)!, '1', 1, Buffer.from(source));
    expect(kind).toBe('reply');
    db().exec("UPDATE inbound_emails SET created_at = '2027-01-12T10:00:00.000Z'");
    recordOpen(token, 'Mozilla/5.0 (Macintosh)', new Date('2027-01-12T11:00:00Z'));
    expect(opens()).toMatchObject({ opens: 1 });
  });

  it('refusée par le serveur : rien n’est suivi', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('refusé'), { responseCode: 550 }));
    await expect(runAsUser(owner, () => reply(alias))).rejects.toThrow('n’est pas parti');
    expect(db().prepare('SELECT COUNT(*) AS n FROM sent_emails').get()).toEqual({ n: 0 });
  });

  it('en pause : se lit encore, n’écrit plus', async () => {
    editMailbox(alias, { active: false });
    expect(runAsUser(owner, ownMailboxes)[0]!.addresses.map(({ id }) => id)).toEqual([box]);
    await expect(runAsUser(owner, () => reply(alias))).rejects.toThrow('plus en service');
  });
});
