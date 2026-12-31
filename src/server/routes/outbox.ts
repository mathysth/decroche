/**
 * Envoi automatique : page « À envoyer » (file à valider, e-mails programmés, derniers envois), réglages de
 * l'envoi, boîtes d'envoi (ajout, test, e-mail de test), séquences (arrêt) et relève des boîtes.
 */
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
import type { SequenceRow } from '../services/outbox/store.js';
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
 * Un commercial ne voit et ne valide que les e-mails de ses prospects ; réglages de l'envoi, relève et boîtes
 * d'envoi sont réservés aux administrateurs. Après une action, la page est renvoyée avec le même périmètre.
 */
const scopedOutbox = () => outboxResponse(salesScope());

outboxRouter.get('/', (_req, res) => {
  res.json(scopedOutbox());
});

outboxRouter.put('/settings', requireAdmin, (req, res) => {
  const update = parseBody(SendingSettingsFields.partial(), req.body);
  const merged = SendingSettingsSchema.safeParse({ ...sendingSettings(), ...update });
  if (!merged.success)
    throw new BadRequestError(merged.error.issues.map((issue) => issue.message).join(' ; '));
  saveSendingSettings(merged.data);
  res.json(scopedOutbox());
});

/** Met des prospects dans la file « À envoyer » (premier e-mail à valider) */
outboxRouter.post('/enqueue', async (req, res) => {
  const { ids } = parseBody(Ids, req.body);
  assertLeadsAccess(ids);
  res.json(await enqueueLeads(ids));
});

/** Valide des e-mails de la file : boîte choisie par rotation, premier créneau, relances automatiques ensuite */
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

/** Arrête une séquence depuis la fiche du prospect */
outboxRouter.post('/sequences/:id/stop', (req, res) => {
  const id = idParam(req);
  assertSequenceAccess(id);
  const sequence = stopSequenceById(id, 'manual');
  res.json(leadDetail(sequence.lead_id));
});

/** Savoir ou non s'il ouvre les prochains e-mails de la suite */
outboxRouter.put('/sequences/:id/tracking', (req, res) => {
  const id = idParam(req);
  assertSequenceAccess(id);
  const { track } = parseBody(z.object({ track: z.boolean() }), req.body);
  updateSequence(id, { track_opens: track ? 1 : 0 });
  res.json(leadDetail(getSequenceRow(id)!.lead_id));
});

/** Allume les relances d'un client dont le premier e-mail est déjà parti */
outboxRouter.post('/leads/:id/follow-ups', async (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  assertLeadAccess(id);
  await startFollowUps(id);
  res.json(leadDetail(id));
});

/** Réponse traitée : le prospect quitte « Réponses à traiter » */
outboxRouter.post('/leads/:id/reply-handled', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  assertLeadAccess(id);
  markReplyHandled(id);
  res.json(leadDetail(id));
});

/** Relève les boîtes tout de suite */
outboxRouter.post('/poll', requireAdmin, async (_req, res) => {
  res.json(await pollMailboxes());
});

// ---- Boîtes d'envoi (admin) ------------------------------------------------------------------------------------

/** Pour l'aperçu d'un e-mail, que tout le monde voit ; à part, car une signature peut contenir une image */
outboxRouter.get('/signatures/:id', (req, res) => {
  const row = getMailboxRow(idParam(req));
  if (!row) throw new NotFoundError('Boîte introuvable');
  const signature: MailboxSignature = { html: row.signature_html ?? '' };
  res.json(signature);
});

outboxRouter.use('/mailboxes', requireAdmin);

const MailboxBase = {
  displayName: z.string().trim().min(1, 'Nom affiché obligatoire').max(120),
  dailyCap: z.number().int().min(1).max(100),
};

outboxRouter.post('/mailboxes', (req, res) => {
  const body = parseBody(
    z.object({
      provider: z.enum(['hostinger', 'google']).default('google'),
      address: z.string().trim().email('Adresse invalide').max(254),
      login: z.string().trim().email('Adresse invalide').max(254).nullable().default(null),
      appPassword: z.string().min(8, 'Mot de passe trop court').max(200),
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
      address: z.string().trim().email('Adresse invalide').max(254),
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
      signature: z.string().max(1_000_000, 'Signature trop lourde : allège ses images').optional(),
    }),
    req.body,
  );
  editMailbox(idParam(req), body);
  res.json(scopedOutbox());
});

/** L'adresse d'où la personne connectée écrit par défaut ; ne change rien pour les autres */
outboxRouter.put('/mailboxes/:id/preferred', (req, res) => {
  const id = idParam(req);
  const { preferred } = parseBody(z.object({ preferred: z.boolean() }), req.body);
  if (!getMailboxRow(id)) throw new NotFoundError('Boîte introuvable');
  preferMailbox(currentUserId()!, preferred ? id : null);
  res.json(scopedOutbox());
});

/** Supprime une boîte : ses séquences en cours s'arrêtent (les relances partent toujours de la même boîte) */
outboxRouter.delete('/mailboxes/:id', (req, res) => {
  const id = idParam(req);
  if (!getMailboxRow(id)) throw new NotFoundError('Boîte introuvable');
  const sequences = db()
    .prepare(
      "SELECT * FROM email_sequences WHERE mailbox_id = ? AND status IN ('pending_approval', 'active')",
    )
    .all(id) as unknown as SequenceRow[];
  for (const sequence of sequences) stopSequence(sequence, 'mailbox_removed');
  deleteMailbox(id);
  res.json(scopedOutbox());
});

outboxRouter.post('/mailboxes/:id/test', async (req, res) => {
  res.json(await testMailbox(idParam(req)));
});

outboxRouter.post('/mailboxes/:id/test-email', async (req, res) => {
  const { to } = parseBody(z.object({ to: z.string().trim().email('Adresse invalide') }), req.body);
  res.json(await sendTestEmail(idParam(req), to));
});

/** L'e-mail de test a-t-il été ouvert ; `message` est rendu à l'envoi, seul celui qui l'a envoyé le connaît */
outboxRouter.get('/mailboxes/:id/test-email', (req, res) => {
  const { message } = parseBody(z.object({ message: z.string().min(1).max(300) }), req.query);
  const opens = opensByMessageId([message]).get(message);
  if (!opens) throw new NotFoundError('E-mail de test introuvable');
  res.json(opens);
});
