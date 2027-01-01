/**
 * Separate program that answers the assistant's queries. SQLite blocks while it searches: here, a query that is too
 * heavy does not stop the application, and it can be killed outright (query.ts).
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
// The application stops: so does it
process.on('disconnect', () => process.exit(0));
