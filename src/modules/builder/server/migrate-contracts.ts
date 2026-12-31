/**
 * Contrats devient un module comme les autres (modules/contracts) : ses contrats et ses modèles de clauses rejoignent
 * `builder_records`, l'échéancier d'un contrat accepté `sale_plans`, et ses PDF signés `module_files`. Les anciennes tables
 * restent telles quelles, pour revenir en arrière.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { dataDir } from '../../../sdk/server.js';

const APP = 'contracts';
const CLAUSES = ['services', 'providerTerms', 'clientTerms', 'endTerms'];

interface Line {
  amountCents: number;
  billing: 'once' | 'monthly' | 'yearly';
}
interface Snapshot {
  title: string;
  startsOn: string;
  commitmentMonths: number | null;
  firstRecurringOn: string | null;
  balanceOn: string | null;
  content: { seller: object; client: object; lines: Line[]; depositPercent: number };
}
interface Row {
  saleId: number;
  snapshot: string;
  finalizedAt: string | null;
  acceptedOn: string | null;
  createdAt: string;
  updatedAt: string;
  pdf: Uint8Array | null;
  signedAt: string | null;
}

function addMonths(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month + months, 0));
  last.setUTCDate(Math.min(date, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}
/** Les échéances d'un contrat, comme le module les comptait le jour de cette migration */
function planOf({ startsOn, commitmentMonths, content, ...dates }: Snapshot) {
  const sum = (billing: Line['billing']) =>
    content.lines.reduce(
      (total, line) => total + (line.billing === billing ? line.amountCents : 0),
      0,
    );
  const once = sum('once');
  const part = Math.round((once * content.depositPercent) / 100);
  const deposit = part < once ? part : 0;
  const endsOn = commitmentMonths === null ? null : addMonths(startsOn, commitmentMonths);
  const payments = [
    { dueOn: startsOn, amountCents: deposit, recurring: false, label: 'Acompte' as string | null },
    {
      dueOn: dates.balanceOn ?? startsOn,
      amountCents: once - deposit,
      recurring: false,
      label: deposit ? 'Solde' : 'Paiement unique',
    },
  ];
  for (const [amountCents, every] of [
    [sum('monthly'), 1],
    [sum('yearly'), 12],
  ] as const)
    for (let month = 0; month < (commitmentMonths ?? 0); month += every) {
      const dueOn = addMonths(dates.firstRecurringOn ?? startsOn, month);
      if (dueOn < endsOn!) payments.push({ dueOn, amountCents, recurring: true, label: null });
    }
  return {
    startsOn,
    endsOn,
    payments: payments
      .filter(({ amountCents }) => amountCents > 0)
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn)),
  };
}

/** Une clé de `files/` se relit sur le disque même quand un S3 est branché depuis */
function keepPdf(pdf: Uint8Array): string {
  const key = `files/${randomUUID()}`;
  mkdirSync(join(dataDir(), 'files'), { recursive: true, mode: 0o700 });
  writeFileSync(join(dataDir(), key), pdf, { flag: 'wx', mode: 0o600 });
  return key;
}

export function contractsToRecords(database: DatabaseSync): void {
  const rows = database
    .prepare(
      `SELECT c.sale_id AS saleId, snapshot, finalized_at AS finalizedAt, accepted_on AS acceptedOn,
         s.created_at AS createdAt, COALESCE(finalized_at, s.updated_at) AS updatedAt, pdf, uploaded_at AS signedAt
       FROM sale_contracts c JOIN sales s ON s.id = c.sale_id
         LEFT JOIN signed_sale_documents ON contract_sale_id = c.sale_id
       ORDER BY c.sale_id`,
    )
    .all() as unknown as Row[];
  const templates = database
    .prepare("SELECT key, value FROM settings WHERE key LIKE 'contract_template.%' AND value <> ''")
    .all() as { key: string; value: string }[];

  if (rows.length || templates.length) {
    const now = new Date().toISOString();
    database
      .prepare(
        `INSERT INTO builder_apps (id, files, created_at, updated_at)
         VALUES (?, '{}', ?, ?) ON CONFLICT (id) DO NOTHING`,
      )
      .run(APP, now, now);
    const insert = database.prepare(
      `INSERT INTO builder_records (app_id, collection, sale_id, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const file = database.prepare(
      'INSERT INTO module_files (module_id, name, size, storage_key, added_at) VALUES (?, ?, ?, ?, ?)',
    );
    const plan = database.prepare(
      'INSERT OR REPLACE INTO sale_plans (sale_id, module_id, plan) VALUES (?, ?, ?)',
    );
    for (const { saleId, snapshot, pdf, signedAt, createdAt, updatedAt, ...state } of rows) {
      const old = JSON.parse(snapshot) as Snapshot;
      const { content, ...terms } = old;
      const { seller, client, lines, depositPercent } = content;
      const signedFileId =
        pdf && signedAt
          ? Number(
              file.run(APP, `contrat-${saleId}-signe.pdf`, pdf.length, keepPdf(pdf), signedAt)
                .lastInsertRowid,
            )
          : null;
      const data = { ...terms, seller, client, lines, depositPercent, ...state, saleId };
      const signed = signedFileId ? { signedFileId, signedAt } : {};
      insert.run(
        APP,
        'contracts',
        saleId,
        JSON.stringify({ ...data, ...signed }),
        createdAt,
        updatedAt,
      );
      if (state.acceptedOn) plan.run(saleId, APP, JSON.stringify(planOf(old)));
    }
    for (const { key, value } of templates) {
      const field = key.split('.')[1]!;
      if (CLAUSES.includes(field))
        insert.run(APP, 'templates', null, JSON.stringify({ field, text: value }), now, now);
    }
  }
  database.exec(`UPDATE settings SET value = replace(value, '"sales.contracts"', '"m.contracts"')
    WHERE key = 'layout' OR key LIKE 'layout.user.%'`);
}
