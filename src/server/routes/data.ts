/**
 * Exports (base SQLite, CSV), sauvegardes et restauration.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import express, { Router, type Response } from 'express';

import { statusLabel } from '../db/statuses.js';
import { listDnc } from '../db/dnc.js';
import { allStatuses, leadRecord, type LeadRow } from '../db/leads.js';
import { exportColumns } from '../modules/registry.js';
import { db } from '../db/index.js';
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

watchActivity('collecte de sites', () => queue.running + queue.queued > 0);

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
  const rows = db()
    .prepare('SELECT * FROM live_leads AS leads ORDER BY id')
    .all() as unknown as LeadRow[];
  const lastCalls = new Map(
    (
      db()
        .prepare('SELECT lead_id, MAX(at) AS at, COUNT(*) AS n FROM call_logs GROUP BY lead_id')
        .all() as { lead_id: number; at: string; n: number }[]
    ).map((row) => [row.lead_id, row]),
  );
  const extra = exportColumns();
  const header = [
    'id',
    'nom',
    'statut',
    'prochaine action',
    'e-mail à envoyer le',
    'site',
    'autres sites',
    'e-mail',
    'téléphone',
    'ville',
    'type',
    'SIRET',
    'contact',
    'notes',
    'appels',
    'dernier appel',
    ...extra.map(({ header }) => header),
    'source',
    'créé le',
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
    ['type', 'valeur', 'raison', 'ajouté le'],
    listDnc().map((entry) => [entry.kind, entry.value, entry.reason, entry.createdAt]),
  );
  sendCsv(res, `ne-plus-contacter-${today()}.csv`, csv);
});

dataRouter.get('/backups', (_req, res) => {
  res.json(listBackups());
});

dataRouter.post('/backups', (_req, res) => {
  createBackup('manuelle');
  res.json(listBackups());
});

dataRouter.get('/backups/:name', (req, res) => {
  const path = backupPath(String(req.params.name));
  if (!path) throw new BadRequestError('Sauvegarde introuvable');
  res.download(path);
});

dataRouter.post('/restore', express.raw({ type: '*/*', limit: '500mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0)
    throw new BadRequestError('Aucun fichier reçu');
  const [work] = activeWork();
  if (work)
    throw new ConflictError(
      `Du travail est en cours (${work}) : attends la fin avant de restaurer.`,
    );
  const dir = mkdtempSync(join(tmpdir(), 'decroche-restore-'));
  try {
    const file = join(dir, 'upload.sqlite');
    writeFileSync(file, req.body);
    const safety = restoreFrom(file);
    // La pause était dans la base remplacée : sans elle, une copie ancienne renvoie des e-mails déjà partis
    if (req.query.pause === '1') saveSendingSettings({ ...sendingSettings(), paused: true });
    // Une sauvegarde d'avant les comptes n'en a aucun ; le premier admin est recréé depuis les secrets
    const accounts = await bootstrapAccounts(config, log);
    if (!accounts.ok) {
      // Sans compte, plus personne n'entre et le serveur ne redémarrerait pas
      putBack(safety);
      throw new ConflictError(
        `Rien n’a changé : cette sauvegarde n’a aucun compte. ${accounts.message}`,
      );
    }
    resumeInterruptedWork(log);
    // Les sessions sont fermées : l'interface se recharge et demande de se reconnecter
    res.append('Set-Cookie', clearSessionCookie(config.secureCookies));
    res.json({
      ok: true,
      safetyBackup: safety,
      // Une copie ancienne rouvre des comptes désactivés depuis : l'admin doit pouvoir les revoir
      activeAccounts: listAccounts()
        .filter((account) => account.active)
        .map(({ name, email, role }) => ({ name, email, role })),
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
