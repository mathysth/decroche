import { CALL_OUTCOME_LABELS, type CallOutcome, db, readStatusNote } from '../../../sdk/server.js';

type CommentSource = 'event' | 'call';

export interface ReviewComment {
  source: CommentSource;
  id: number;
  leadId: number;
  label: string;
  note: string;
  included: boolean;
  refusal: boolean;
  summary: string | null;
  error: string | null;
}

interface CommentRow {
  id: number;
  lead_id: number;
  kind: string;
  note: string;
  include_in_ai: number;
  ai_summary: string | null;
  ai_error: string | null;
}

const commentSources = {
  event: {
    table: 'lead_events',
    kind: 'kind',
    note: 'detail',
    where: "AND kind IN ('note', 'status_note')",
  },
  call: { table: 'call_logs', kind: 'outcome', note: 'note', where: '' },
} as const;

function toComment(source: CommentSource, row: CommentRow): ReviewComment | null {
  const statusNote =
    source === 'event' && row.kind === 'status_note' ? readStatusNote(row.note) : null;
  if (row.kind === 'status_note' && !statusNote) return null;
  return {
    source,
    id: row.id,
    leadId: row.lead_id,
    label:
      statusNote?.label ??
      (source === 'call' ? CALL_OUTCOME_LABELS[row.kind as CallOutcome] : 'Note de suivi'),
    note: statusNote?.note ?? row.note,
    included: row.include_in_ai === 1,
    refusal: statusNote?.refusal ?? (source === 'call' && row.kind === 'pas_interesse'),
    summary: row.ai_summary,
    error: row.ai_error,
  };
}

function selectComments(source: CommentSource): string {
  const { table, kind, note, where } = commentSources[source];
  return `SELECT id, lead_id, ${kind} AS kind, ${note} AS note, include_in_ai, ai_summary, ai_error
    FROM ${table} WHERE TRIM(COALESCE(${note}, '')) <> '' ${where}`;
}

export function listReviewComments(leadId?: number): ReviewComment[] {
  return (['event', 'call'] as const).flatMap((source) => {
    const select = selectComments(source);
    const rows = (leadId === undefined
      ? db()
          .prepare(
            `${select} AND include_in_ai = 1 AND ai_summary IS NULL
            AND lead_id IN (SELECT id FROM live_leads) ORDER BY id`,
          )
          .all()
      : db()
          .prepare(`${select} AND lead_id = ? ORDER BY id`)
          .all(leadId)) as unknown as CommentRow[];
    return rows.flatMap((row) => toComment(source, row) ?? []);
  });
}

export function readReviewComment(source: CommentSource, id: number): ReviewComment | null {
  const row = db()
    .prepare(`${selectComments(source)} AND id = ?`)
    .get(id) as CommentRow | undefined;
  return row ? toComment(source, row) : null;
}

export function saveCommentReview(
  source: CommentSource,
  id: number,
  summary: string | null,
  error: string | null,
): void {
  db()
    .prepare(`UPDATE ${commentSources[source].table} SET ai_summary = ?, ai_error = ? WHERE id = ?`)
    .run(summary, error, id);
}
