/** The assistant's reads during one answer: a copy of the data, taken at the first query */
import { fork, type ChildProcess } from 'node:child_process';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  assistantTables,
  dayKey,
  dbPath,
  getLeadRow,
  isFirstCall,
  leadEmails,
  listLeads,
  stageOf,
  statusLabel,
  todosOf,
} from '../../../sdk/server.js';

import { tablesFor, type ClientRow, type QueryResult, type SnapshotInput } from './tables.js';

const OPEN_MS = 20_000;
const QUERY_MS = 8000;
const PROGRAM = fileURLToPath(
  new URL(`./query-process${extname(import.meta.url)}`, import.meta.url),
);

/** Clients as the UI shows them: stage, next thing to do, status in plain words */
export function clientRows(scope: number | null, timeZone: string, now = new Date()): ClientRow[] {
  const today = dayKey(now, timeZone);
  return listLeads({ assignedTo: scope ?? undefined }).map((lead) => {
    const row = getLeadRow(lead.id);
    // The closest one; without a date, it means now
    const [next] = todosOf(lead, now).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
    // The day of the person asking, not the server's
    const due = todosOf(lead, now).some(
      (todo) =>
        !isFirstCall(lead, todo) && (!todo.at || dayKey(new Date(todo.at), timeZone) <= today),
    );
    return {
      id: lead.id,
      name: lead.name ?? lead.website ?? lead.email,
      activity: lead.activity,
      city: lead.city,
      website: lead.website,
      email: lead.email,
      all_emails: leadEmails(row).join(', ') || null,
      phone: lead.phone,
      contact_name: lead.contactName,
      capacity: lead.capacity,
      status_key: lead.status,
      status: statusLabel(lead.status),
      also_statuses: lead.alsoStatuses.map(statusLabel).join(', ') || null,
      link_sent_at: lead.linkSentAt,
      stage: stageOf(lead, now),
      next_step: next?.kind ?? null,
      next_step_at: next?.at ?? null,
      to_do_today: Number(due),
      never_called: Number(!!next && isFirstCall(lead, next)),
      last_contact_at: lead.lastContactAt,
      last_call_at: lead.lastCallAt,
      reply_at: lead.replyAt,
      reply_excerpt: lead.replyExcerpt,
      assigned_to_id: lead.assignedUserId,
      assigned_to: lead.assignedUserName,
      source: lead.source,
      fit_score: lead.fitScore,
      notes: row.notes,
      created_at: row.created_at,
      updated_at: lead.updatedAt,
    };
  });
}

type Reply = { ok: true } | { result: QueryResult } | { error: string };

export class DataReader {
  private child: ChildProcess | null = null;

  constructor(
    private readonly scope: number | null,
    private readonly timeZone: string,
  ) {}

  async query(sql: string): Promise<QueryResult> {
    if (!this.child) await this.open();
    const reply = await this.ask({ sql }, QUERY_MS);
    if ('error' in reply) throw new Error(reply.error);
    return (reply as { result: QueryResult }).result;
  }

  close(): void {
    this.child?.kill('SIGKILL');
    this.child = null;
  }

  private async open(): Promise<void> {
    this.child = fork(PROGRAM, [], {
      // Nothing from the application's settings: no keys, no .env files
      env: {},
      execArgv: process.execArgv.filter((arg) => !arg.startsWith('--env-file')),
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const open: SnapshotInput = {
      path: dbPath(),
      clients: clientRows(this.scope, this.timeZone),
      tables: tablesFor(this.scope === null, assistantTables()),
      scope: this.scope,
      timeZone: this.timeZone,
    };
    const reply = await this.ask({ open }, OPEN_MS);
    if ('error' in reply) {
      this.close();
      throw new Error(reply.error);
    }
  }

  private ask(message: object, ms: number): Promise<Reply> {
    const child = this.child!;
    return new Promise((resolve, reject) => {
      const done = (finish: () => void) => {
        clearTimeout(timer);
        child.off('message', onMessage);
        child.off('exit', onExit);
        child.off('error', onExit);
        finish();
      };
      const onMessage = (reply: unknown) => done(() => resolve(reply as Reply));
      const onExit = () =>
        done(() => {
          this.child = null;
          reject(new Error('La lecture des données s’est arrêtée.'));
        });
      const timer = setTimeout(() => {
        done(() => reject(new Error('Requête trop longue : simplifie-la.')));
        this.close();
      }, ms);
      child.on('message', onMessage);
      child.on('exit', onExit);
      child.on('error', onExit);
      child.send(message);
    });
  }
}
