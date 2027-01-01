/**
 * Automatic sending: “To send” page (queue to approve, scheduled e-mails, latest sends), sending settings, sending
 * mailboxes (add, test, test e-mail), sequences (stopping) and mailbox checking.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';

import type { MailboxSignature } from '../../shared/outbox.js';

import { getLeadRow } from '../db/leads.js';
import { outboxResponse, pollMailboxes } from '../services/outbox/index.js';
import { addAlias, addMailbox, editMailbox, testMailbox } from '../services/outbox/mailboxes.js';
import {
  approveEmails,
  cancelEmail,
  enqueueLeads,
  markReplyHandled,
  retryEmail,
  startFollowUps,
  stopSequence,
  stopSequenceById,
} from '../services/outbox/sequences.js';
import {
  saveSendingSettings,
  sendingSettings,
  SendingSettingsFields,
  SendingSettingsSchema,
} from '../services/outbox/settings.js';
import {
  deleteMailbox,
  getMailboxRow,
  getSequenceRow,
  preferMailbox,
  updateSequence,
} from '../services/outbox/store.js';
import { sendTestEmail } from '../services/outbox/test-email.js';
import { opensByMessageId } from '../services/outbox/tracking.js';
import { NotFoundError } from '../db/leads.js';
import { db } from '../db/index.js';
import { emailSequences } from '../db/schema/index.js';
import { leadDetail } from './leads.js';
import {
  assertLeadAccess,
  assertLeadsAccess,
  assertOutgoingAccess,
  assertSequenceAccess,
  requireAdmin,
} from '../services/accounts/access.js';
import { currentUserId, salesScope } from '../services/accounts/context.js';
import { BadRequestError, idParam, parseBody } from './http.js';

export const outboxRouter = Router();

const Ids = z.object({ ids: z.array(z.number().int().positive()).min(1).max(500) });

/**
 * A salesperson only sees and approves the e-mails of their own leads; sending settings, mailbox checking and sending
 * mailboxes are admin-only. After an action, the page is returned with the same scope.
 */
const scopedOutbox = () => outboxResponse(salesScope());

outboxRouter.get('/', (_req, res) => {
  res.json(scopedOutbox());
});

outboxRouter.put('/settings', requireAdmin, (req, res) => {
  const update = parseBody(SendingSettingsFields.partial(), req.body);
  const merged = SendingSettingsSchema.safeParse({ ...sendingSettings(), ...update });
  if (!merged.success)
    throw new BadRequestError(merged.error.issues.map((issue) => issue.message).join('; '));
  saveSendingSettings(merged.data);
  res.json(scopedOutbox());
});

/** Puts leads in the “To send” queue (first e-mail to approve) */
outboxRouter.post('/enqueue', async (req, res) => {
  const { ids } = parseBody(Ids, req.body);
  assertLeadsAccess(ids);
  res.json(await enqueueLeads(ids));
});

/** Approves e-mails from the queue: mailbox picked by rotation, first slot, then automatic follow-ups */
outboxRouter.post('/approve', async (req, res) => {
  const { ids } = parseBody(Ids, req.body);
  assertOutgoingAccess(ids);
  res.json(await approveEmails(ids));
});

outboxRouter.post('/emails/:id/cancel', (req, res) => {
  const id = idParam(req);
  assertOutgoingAccess([id]);
  cancelEmail(id);
  res.json(scopedOutbox());
});

outboxRouter.post('/emails/:id/retry', (req, res) => {
  const id = idParam(req);
  assertOutgoingAccess([id]);
  retryEmail(id);
  res.json(scopedOutbox());
});

/** Stops a sequence from the lead's record */
outboxRouter.post('/sequences/:id/stop', (req, res) => {
  const id = idParam(req);
  assertSequenceAccess(id);
  const sequence = stopSequenceById(id, 'manual');
  res.json(leadDetail(sequence.lead_id));
});

/** Whether or not to know if they open the next e-mails of the sequence */
outboxRouter.put('/sequences/:id/tracking', (req, res) => {
  const id = idParam(req);
  assertSequenceAccess(id);
  const { track } = parseBody(z.object({ track: z.boolean() }), req.body);
  updateSequence(id, { track_opens: track ? 1 : 0 });
  res.json(leadDetail(getSequenceRow(id)!.lead_id));
});

/** Turns on follow-ups for a client whose first e-mail has already gone out */
outboxRouter.post('/leads/:id/follow-ups', async (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  assertLeadAccess(id);
  await startFollowUps(id);
  res.json(leadDetail(id));
});

/** Reply handled: the lead leaves “Replies to handle” */
outboxRouter.post('/leads/:id/reply-handled', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  assertLeadAccess(id);
  markReplyHandled(id);
  res.json(leadDetail(id));
});

/** Checks the mailboxes right away */
outboxRouter.post('/poll', requireAdmin, async (_req, res) => {
  res.json(await pollMailboxes());
});

// ---- Sending mailboxes (admin) ------------------------------------------------------------------------------------

/** For the preview of an e-mail, which everyone sees; separate, because a signature can contain an image */
outboxRouter.get('/signatures/:id', (req, res) => {
  const row = getMailboxRow(idParam(req));
  if (!row) throw new NotFoundError('Mailbox not found');
  const signature: MailboxSignature = { html: row.signature_html ?? '' };
  res.json(signature);
});

outboxRouter.use('/mailboxes', requireAdmin);

const MailboxBase = {
  displayName: z.string().trim().min(1, 'Display name required').max(120),
  dailyCap: z.number().int().min(1).max(100),
};

outboxRouter.post('/mailboxes', (req, res) => {
  const body = parseBody(
    z.object({
      provider: z.enum(['hostinger', 'google']).default('google'),
      address: z.string().trim().email('Invalid address').max(254),
      login: z.string().trim().email('Invalid address').max(254).nullable().default(null),
      appPassword: z.string().min(8, 'Password too short').max(200),
      displayName: MailboxBase.displayName,
      dailyCap: MailboxBase.dailyCap.nullable().optional(),
    }),
    req.body,
  );
  addMailbox({ ...body, dailyCap: body.dailyCap ?? null });
  res.status(201).json(scopedOutbox());
});

outboxRouter.post('/mailboxes/:id/aliases', (req, res) => {
  const body = parseBody(
    z.object({
      address: z.string().trim().email('Invalid address').max(254),
      displayName: MailboxBase.displayName,
      preferred: z.boolean().default(false),
    }),
    req.body,
  );
  const alias = addAlias(idParam(req), body);
  if (body.preferred) preferMailbox(currentUserId()!, alias);
  res.status(201).json(scopedOutbox());
});

outboxRouter.patch('/mailboxes/:id', (req, res) => {
  const body = parseBody(
    z.object({
      displayName: MailboxBase.displayName.optional(),
      appPassword: z.string().min(8).max(200).optional(),
      dailyCap: MailboxBase.dailyCap.optional(),
      active: z.boolean().optional(),
      signature: z.string().max(1_000_000, 'Signature too large: use lighter images').optional(),
    }),
    req.body,
  );
  editMailbox(idParam(req), body);
  res.json(scopedOutbox());
});

/** The address the signed-in person writes from by default; changes nothing for others */
outboxRouter.put('/mailboxes/:id/preferred', (req, res) => {
  const id = idParam(req);
  const { preferred } = parseBody(z.object({ preferred: z.boolean() }), req.body);
  if (!getMailboxRow(id)) throw new NotFoundError('Mailbox not found');
  preferMailbox(currentUserId()!, preferred ? id : null);
  res.json(scopedOutbox());
});

/** Deletes a mailbox: its ongoing sequences stop (follow-ups always go out from the same mailbox) */
outboxRouter.delete('/mailboxes/:id', (req, res) => {
  const id = idParam(req);
  if (!getMailboxRow(id)) throw new NotFoundError('Mailbox not found');
  const sequences = db()
    .select()
    .from(emailSequences)
    .where(
      and(
        eq(emailSequences.mailbox_id, id),
        inArray(emailSequences.status, ['pending_approval', 'active']),
      ),
    )
    .all();
  for (const sequence of sequences) stopSequence(sequence, 'mailbox_removed');
  deleteMailbox(id);
  res.json(scopedOutbox());
});

outboxRouter.post('/mailboxes/:id/test', async (req, res) => {
  res.json(await testMailbox(idParam(req)));
});

outboxRouter.post('/mailboxes/:id/test-email', async (req, res) => {
  const { to } = parseBody(z.object({ to: z.string().trim().email('Invalid address') }), req.body);
  res.json(await sendTestEmail(idParam(req), to));
});

/** Whether the test e-mail was opened; `message` is returned on sending, only the person who sent it knows it */
outboxRouter.get('/mailboxes/:id/test-email', (req, res) => {
  const { message } = parseBody(z.object({ message: z.string().min(1).max(300) }), req.query);
  const opens = opensByMessageId([message]).get(message);
  if (!opens) throw new NotFoundError('Test email not found');
  res.json(opens);
});
