/** Place des onglets et des blocs : une pour l'équipe, et ce que chacun a changé pour lui */
import { z } from 'zod';

import {
  ALWAYS_SHOWN,
  LAYOUT_AREAS,
  LAYOUT_ENTRIES_MAX,
  LAYOUT_KEY,
  LAYOUT_LABEL_MAX,
  type Layout,
  type LayoutArea,
  type LayoutEntry,
} from '../../shared/layout.js';
import { readSetting, writeSetting } from '../db/settings.js';

const KEY = 'layout';

export const LayoutEntriesSchema = z
  .array(
    z.object({
      key: z.string().regex(LAYOUT_KEY),
      label: z.string().trim().max(LAYOUT_LABEL_MAX).optional(),
      hidden: z.boolean().optional(),
    }),
  )
  .max(LAYOUT_ENTRIES_MAX)
  .refine((entries) => new Set(entries.map(({ key }) => key)).size === entries.length, {
    message: 'Un élément est cité deux fois.',
  });
const LayoutSchema = z.object(
  Object.fromEntries(LAYOUT_AREAS.map((area) => [area, LayoutEntriesSchema.optional()])) as Record<
    LayoutArea,
    z.ZodOptional<typeof LayoutEntriesSchema>
  >,
);

const keyOf = (userId: number | null) => (userId === null ? KEY : `${KEY}.user.${userId}`);

/** `null` : la disposition de l'équipe. Lecture tolérante : une valeur illisible vaut « rien de changé ». */
export function readLayout(userId: number | null): Layout {
  try {
    const parsed = LayoutSchema.safeParse(JSON.parse(readSetting(keyOf(userId)) ?? '{}'));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** `entries` null : cet endroit revient à la disposition de l'équipe, ou à celle de départ pour l'équipe */
export function saveLayout(
  userId: number | null,
  area: LayoutArea,
  entries: readonly LayoutEntry[] | null,
): void {
  const { [area]: _, ...others } = readLayout(userId);
  const next: Layout = entries
    ? {
        ...others,
        [area]: entries.map(({ key, label, hidden }) => ({
          key,
          ...(label ? { label } : {}),
          ...(hidden && !ALWAYS_SHOWN[area].includes(key) ? { hidden } : {}),
        })),
      }
    : others;
  writeSetting(keyOf(userId), Object.keys(next).length ? JSON.stringify(next) : null);
}
