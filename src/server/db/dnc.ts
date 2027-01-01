/** “Do not contact” list: emails, domains, phone numbers and SIRET, with the reason and the date. */
import { desc, eq } from 'drizzle-orm';

import type { DncEntry, DncKind } from '../../shared/types.js';
import {
  describeRule,
  matchDoNotContact,
  type DncRule,
  type Identifiers,
} from '../lib/matching.js';
import { db, nowIso } from './index.js';
import { doNotContact } from './schema/index.js';

export function listDnc(): DncEntry[] {
  return db()
    .select({
      id: doNotContact.id,
      kind: doNotContact.kind,
      value: doNotContact.value,
      reason: doNotContact.reason,
      createdAt: doNotContact.created_at,
    })
    .from(doNotContact)
    .orderBy(desc(doNotContact.created_at))
    .all();
}

export function dncRules(): DncRule[] {
  return db()
    .select({ kind: doNotContact.kind, value: doNotContact.value, reason: doNotContact.reason })
    .from(doNotContact)
    .all();
}

/** Adds an entry (value already normalized); no effect if it exists */
export function addDnc(kind: DncKind, value: string, reason: string | null): void {
  db()
    .insert(doNotContact)
    .values({ kind, value, reason, created_at: nowIso() })
    .onConflictDoNothing({ target: [doNotContact.kind, doNotContact.value] })
    .run();
}

export function removeDnc(id: number): void {
  db().delete(doNotContact).where(eq(doNotContact.id, id)).run();
}

/** “Do not contact” reasons that affect these identifiers (empty: contact is allowed) */
export function blockingReasons(ids: Identifiers): string[] {
  return matchDoNotContact(ids, dncRules()).map(describeRule);
}

export class DoNotContactError extends Error {
  constructor(reasons: string[]) {
    super(`This client is on the “Do not contact” list: ${reasons.join(', ')}`);
    this.name = 'DoNotContactError';
  }
}

export function assertContactable(ids: Identifiers): void {
  const reasons = blockingReasons(ids);
  if (reasons.length > 0) throw new DoNotContactError(reasons);
}
