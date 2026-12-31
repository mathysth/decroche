import { z } from 'zod';

/** Taille d'une note posée en changeant d'étape, en caractères */
export const STATUS_NOTE_MAX = 4_000;

const StatusNoteSchema = z.object({
  label: z.string(),
  note: z.string(),
  includeInAi: z.boolean(),
  refusal: z.boolean(),
  summary: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
});

export type StatusNote = z.infer<typeof StatusNoteSchema>;

export function readStatusNote(detail: string | null): StatusNote | null {
  if (!detail) return null;
  try {
    const result = StatusNoteSchema.safeParse(JSON.parse(detail));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
