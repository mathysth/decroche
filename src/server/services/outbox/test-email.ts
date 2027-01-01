import { randomUUID } from 'node:crypto';

import { eq, like, or } from 'drizzle-orm';

import { normalizeEmail } from '../../../shared/normalize.js';
import { db, nowIso } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';
import { liveLeads } from '../../db/schema/index.js';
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
  if (!row) throw new NotFoundError('Mailbox not found');
  const address = normalizeEmail(to);
  if (!address) throw new ConflictError('Invalid test address.');
  const known = db()
    .select({ id: liveLeads.id })
    .from(liveLeads)
    .where(or(eq(liveLeads.email, address), like(liveLeads.record_json, `%"${address}"%`)))
    .limit(1)
    .get();
  if (known)
    throw new ConflictError(
      'This address belongs to a client: the test only goes to an address of yours.',
    );
  const account = mailboxAccount(row);
  const messageId = `<${randomUUID()}@${domainOf(row.address)}>`;
  const email = composeEmail({
    step: 'email_after_call',
    subject: 'Test email from Décroche',
    body: [
      'Hello,',
      `Décroche is sending you this test message from ${row.address}, the same way it will send your emails: text and HTML.`,
      'Reply to check that the mailbox is being read. Your reply isn’t linked to any client: it will be ignored.',
      row.display_name,
    ].join('\n\n'),
    firstSubject: null,
    language: 'en',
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
    throw new ConflictError(`Couldn’t send the test: ${connectionError(error, account)}`);
  }
  markTrackedSent(tracked.id, nowIso(), null);
  return { messageId };
}
