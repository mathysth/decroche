import { randomUUID } from 'node:crypto';

import { normalizeEmail } from '../../../shared/normalize.js';
import { db, nowIso } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';
import { ConflictError } from '../../lib/errors.js';
import { deliver } from './deliver.js';
import { deliveryUnknown } from './delivery.js';
import { connectionError, mailboxAccount } from './mailboxes.js';
import { composeEmail, domainOf } from './message.js';
import { getMailboxRow } from './store.js';
import { forgetTracked, markTrackedSent, pixelUrl, trackEmail } from './tracking.js';

/**
 * Test email to one of the founder's addresses, even in test mode (they are the one asking). Never to a lead: an
 * address known among the leads is refused. It carries the tracking image, to try that too.
 */
export async function sendTestEmail(id: number, to: string): Promise<{ messageId: string }> {
  const row = getMailboxRow(id);
  if (!row) throw new NotFoundError('Boîte introuvable');
  const address = normalizeEmail(to);
  if (!address) throw new ConflictError('Adresse de test invalide.');
  const known = db()
    .prepare('SELECT 1 FROM live_leads AS leads WHERE email = ? OR record_json LIKE ? LIMIT 1')
    .get(address, `%"${address}"%`);
  if (known)
    throw new ConflictError(
      'Cette adresse est celle d’un client : le test ne part qu’à une adresse à toi.',
    );
  const account = mailboxAccount(row);
  const messageId = `<${randomUUID()}@${domainOf(row.address)}>`;
  const email = composeEmail({
    step: 'email_after_call',
    subject: 'Test d’envoi de Décroche',
    body: [
      'Bonjour,',
      `Décroche t’envoie ce message de test depuis ${row.address}, comme il enverra tes e-mails : texte et HTML.`,
      'Réponds pour vérifier que la boîte est bien lue. Ta réponse n’est rattachée à aucun client : elle sera ignorée.',
      row.display_name,
    ].join('\n\n'),
    firstSubject: null,
    language: 'fr',
    image: null,
    from: { address: row.address, displayName: row.display_name },
    to: address,
    messageId,
    previousMessageIds: [],
    signature: row.signature_html,
  });
  const tracked = trackEmail({
    leadId: null,
    mailboxId: row.id,
    outgoingId: null,
    to: address,
    messageId,
    track: true,
  });
  try {
    await deliver(
      account,
      {
        leadId: 0,
        to: address,
        subject: email.subject,
        body: email.text,
        html: email.html,
        messageId,
        headers: email.headers,
      },
      { pixel: pixelUrl(tracked), dryRun: false },
    );
  } catch (error) {
    if (!deliveryUnknown(error)) forgetTracked(tracked.id);
    throw new ConflictError(`Envoi du test impossible : ${connectionError(error, account)}`);
  }
  markTrackedSent(tracked.id, nowIso(), null);
  return { messageId };
}
