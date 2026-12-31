/**
 * Programme à part qui répond aux requêtes de l'assistant. SQLite bloque pendant qu'il cherche : ici, une requête trop
 * lourde n'arrête pas l'application, et on peut la couper net (query.ts).
 */
import { buildSnapshot, runQuery, type SnapshotInput } from './tables.js';

type Request = { open: SnapshotInput } | { sql: string };
let snapshot: ReturnType<typeof buildSnapshot> | null = null;

process.on('message', (request: Request) => {
  try {
    if ('open' in request) {
      snapshot = buildSnapshot(request.open);
      process.send?.({ ok: true });
    } else process.send?.({ result: runQuery(snapshot!, request.sql) });
  } catch (error) {
    process.send?.({ error: error instanceof Error ? error.message : String(error) });
  }
});
// L'application s'arrête : lui aussi
process.on('disconnect', () => process.exit(0));
