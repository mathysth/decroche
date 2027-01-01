/** Exports (SQLite database, CSV), backups and restore. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { asc, count, max } from 'drizzle-orm';
import express, { Router, type Response } from 'express';

import { statusLabel } from '../db/statuses.js';
import { listDnc } from '../db/dnc.js';
import { allStatuses, leadRecord } from '../db/leads.js';
import { exportColumns } from '../modules/registry.js';
import { db } from '../db/index.js';
import { callLogs, liveLeads } from '../db/schema/index.js';
import { parseEmails } from '../lib/emails.js';
import { parseWebsites } from '../lib/websites.js';
import { toCsv } from '../../shared/csv.js';
import {
  backupPath,
  createBackup,
  listBackups,
  putBack,
  restoreFrom,
  snapshotTo,
} from '../services/backup/index.js';
import { resumeInterruptedWork } from '../services/backup/resume.js';
import { queue } from '../services/jobs/index.js';
import { saveSendingSettings, sendingSettings } from '../services/outbox/settings.js';
import { activeWork, watchActivity } from '../lib/activity.js';
import { ConflictError } from '../lib/errors.js';
import { BadRequestError } from './http.js';
import { config } from '../config.js';
import { clearSessionCookie } from '../auth.js';
import { bootstrapAccounts } from '../services/accounts/index.js';
import { listAccounts } from '../services/accounts/store.js';

export const dataRouter = Router();

const log = (message: string) => console.log(`[decroche] ${message}`);

watchActivity('reading websites', () => queue.running + queue.queued > 0);

const today = () => new Date().toISOString().slice(0, 10);

function sendCsv(res: Response, fileName: string, csv: string): void {
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="${fileName}"`);
  res.send(csv);
}

dataRouter.get('/export/db', (_req, res) => {
  const dir = mkdtempSync(join(tmpdir(), 'decroche-export-'));
  const file = join(dir, `decroche-${today()}.sqlite`);
  snapshotTo(file);
  res.download(file, `decroche-${today()}.sqlite`, () =>
    rmSync(dir, { recursive: true, force: true }),
  );
});

dataRouter.get('/export/leads.csv', (_req, res) => {
  const rows = db().select().from(liveLeads).orderBy(asc(liveLeads.id)).all();
  const lastCalls = new Map(
    db()
      .select({ lead_id: callLogs.lead_id, at: max(callLogs.at), n: count() })
      .from(callLogs)
      .groupBy(callLogs.lead_id)
      .all()
      .map((row) => [row.lead_id, row]),
  );
  const extra = exportColumns();
  const header = [
    'id',
    'name',
    'status',
    'next action',
    'email to send on',
    'website',
    'other websites',
    'email',
    'phone',
    'city',
    'type',
    'SIRET',
    'contact',
    'notes',
    'calls',
    'last call',
    ...extra.map(({ header }) => header),
    'source',
    'created on',
  ];
  const csv = toCsv(
    header,
    rows.map((row) => {
      const record = leadRecord(row);
      const calls = lastCalls.get(row.id);
      return [
        row.id,
        row.name ?? record?.name,
        allStatuses(row).map(statusLabel).join(', '),
        row.next_action_at,
        row.email_due_at,
        row.website,
        parseWebsites(row.other_websites).join(' '),
        [row.email ?? record?.emails.join(' '), ...parseEmails(row.other_emails)]
          .filter(Boolean)
          .join(' '),
        row.phone ?? record?.phones.join(' '),
        row.city ?? record?.city,
        record?.activity,
        record?.siret,
        record?.contactName,
        row.notes,
        calls?.n ?? 0,
        calls?.at,
        ...extra.map(({ value }) => value(row.id)),
        row.source,
        row.created_at,
      ];
    }),
  );
  sendCsv(res, `clients-${today()}.csv`, csv);
});

dataRouter.get('/export/dnc.csv', (_req, res) => {
  const csv = toCsv(
    ['type', 'value', 'reason', 'added on'],
    listDnc().map((entry) => [entry.kind, entry.value, entry.reason, entry.createdAt]),
  );
  sendCsv(res, `do-not-contact-${today()}.csv`, csv);
});

dataRouter.get('/backups', (_req, res) => {
  res.json(listBackups());
});

dataRouter.post('/backups', (_req, res) => {
  createBackup('manual');
  res.json(listBackups());
});

dataRouter.get('/backups/:name', (req, res) => {
  const path = backupPath(String(req.params.name));
  if (!path) throw new BadRequestError('Backup not found');
  res.download(path);
});

dataRouter.post('/restore', express.raw({ type: '*/*', limit: '500mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0)
    throw new BadRequestError('No file received');
  const [work] = activeWork();
  if (work)
    throw new ConflictError(
      `Something is still running (${work}): wait until it finishes before restoring.`,
    );
  const dir = mkdtempSync(join(tmpdir(), 'decroche-restore-'));
  try {
    const file = join(dir, 'upload.sqlite');
    writeFileSync(file, req.body);
    const safety = restoreFrom(file);
    // The pause was in the replaced database: without it, an old copy resends emails already sent
    if (req.query.pause === '1') saveSendingSettings({ ...sendingSettings(), paused: true });
    // A backup from before accounts has none; the first admin is recreated from the secrets
    const accounts = await bootstrapAccounts(config, log);
    if (!accounts.ok) {
      // Without an account, nobody gets in anymore and the server would not restart
      putBack(safety);
      throw new ConflictError(`Nothing changed: this backup has no account. ${accounts.message}`);
    }
    resumeInterruptedWork(log);
    // Sessions are closed: the interface reloads and asks to sign in again
    res.append('Set-Cookie', clearSessionCookie(config.secureCookies));
    res.json({
      ok: true,
      safetyBackup: safety,
      // An old copy reopens accounts deactivated since: the admin must be able to see them again
      activeAccounts: listAccounts()
        .filter((account) => account.active)
        .map(({ name, email, role }) => ({ name, email, role })),
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
