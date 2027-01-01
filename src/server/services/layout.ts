/** Position of tabs, blocks and the menu: one for the team, and what each person changed for themselves */
import { z } from 'zod';

import { USER_ROLES } from '../../shared/accounts.js';
import {
  ALWAYS_SHOWN,
  LAYOUT_ENTRIES_MAX,
  LAYOUT_KEY,
  LAYOUT_LABEL_MAX,
  SEEN_MAX,
  type Layout,
  type LayoutArea,
  type LayoutEntry,
} from '../../shared/layout.js';
import {
  ICON_NAME,
  SPACE_CATEGORIES,
  SPACE_ID,
  SPACE_CHOICES_MAX,
  type SpacesLayout,
} from '../../shared/spaces.js';
import { readSetting, writeSetting } from '../db/settings.js';

const KEY = 'layout';

const Key = z.string().regex(LAYOUT_KEY);
const Label = z.string().trim().max(LAYOUT_LABEL_MAX);
const Icon = z.string().regex(ICON_NAME);
const distinct = (ids: readonly string[]) => new Set(ids).size === ids.length;
const TWICE = { message: 'Un élément est cité deux fois.' };

export const LayoutEntriesSchema = z
  .array(z.object({ key: Key, label: Label.optional(), hidden: z.boolean().optional() }))
  .max(LAYOUT_ENTRIES_MAX)
  .refine((list) => distinct(list.map(({ key }) => key)), TWICE);

/** Added or removed, never both */
const flags = { added: z.literal(true).optional(), removed: z.literal(true).optional() };
const oneFlag = ({ added, removed }: { added?: true; removed?: true }) => !(added && removed);
const AudienceSchema = z.strictObject({
  roles: z.array(z.enum(USER_ROLES)).max(USER_ROLES.length),
  users: z.array(z.int().positive()).max(200),
});
const SpaceSchema = z
  .strictObject({
    id: z.string().regex(SPACE_ID),
    label: Label.min(1).optional(),
    icon: Icon.optional(),
    home: Key.nullable().optional(),
    audience: AudienceSchema.optional(),
    items: z
      .array(z.strictObject({ key: Key, ...flags }).refine(oneFlag))
      .max(LAYOUT_ENTRIES_MAX)
      .refine((list) => distinct(list.map(({ key }) => key)), TWICE)
      .optional(),
    ...flags,
  })
  .refine(oneFlag);
export const SpacesSchema = z.strictObject({
  base: z.array(z.enum(SPACE_CATEGORIES)).max(SPACE_CATEGORIES.length).refine(distinct, TWICE),
  spaces: z
    .array(SpaceSchema)
    .max(SPACE_CHOICES_MAX)
    .refine((list) => distinct(list.map(({ id }) => id)), TWICE),
  pages: z
    .array(z.strictObject({ key: Key, label: Label.min(1).optional(), icon: Icon.optional() }))
    .max(LAYOUT_ENTRIES_MAX)
    .refine((list) => distinct(list.map(({ key }) => key)), TWICE),
}) satisfies z.ZodType<SpacesLayout>;
export const SeenSchema = z.array(Key).max(SEEN_MAX);

const PARTS: { [K in keyof Layout]-?: z.ZodType<Layout[K]> } = {
  'lead-tabs': LayoutEntriesSchema,
  'lead-blocks': LayoutEntriesSchema,
  nav: LayoutEntriesSchema,
  sales: LayoutEntriesSchema,
  spaces: SpacesSchema,
  seen: SeenSchema,
};

const keyOf = (userId: number | null) => (userId === null ? KEY : `${KEY}.user.${userId}`);

/** `null`: the team's layout. Lenient reading: an unreadable part counts as “nothing changed”, not the others. */
export function readLayout(userId: number | null): Layout {
  try {
    const stored = JSON.parse(readSetting(keyOf(userId)) ?? '{}') as Record<string, unknown> | null;
    return Object.fromEntries(
      Object.entries(PARTS).flatMap(([name, schema]) => {
        const parsed = schema.safeParse(stored?.[name]);
        return parsed.success && parsed.data !== undefined ? [[name, parsed.data]] : [];
      }),
    );
  } catch {
    return {};
  }
}

function write(userId: number | null, next: Layout): void {
  const text = JSON.stringify(next);
  writeSetting(keyOf(userId), text === '{}' ? null : text);
}

/** `entries` null: this place goes back to the team's layout, or to the default one for the team */
export function saveLayout(
  userId: number | null,
  area: LayoutArea,
  entries: readonly LayoutEntry[] | null,
): void {
  write(userId, {
    ...readLayout(userId),
    [area]: entries?.map(({ key, label, hidden }) => ({
      key,
      ...(label ? { label } : {}),
      ...(hidden && !ALWAYS_SHOWN[area].includes(key) ? { hidden } : {}),
    })),
  });
}

/** The menu from before workspaces is erased with the first rearrangement, or when starting from scratch */
export function saveSpaces(userId: number | null, spaces: SpacesLayout | null): void {
  write(userId, {
    ...readLayout(userId),
    nav: undefined,
    sales: undefined,
    // Restricting a workspace to some people only makes sense for the team
    spaces:
      userId === null || !spaces
        ? (spaces ?? undefined)
        : { ...spaces, spaces: spaces.spaces.map(({ audience: _, ...space }) => space) },
  });
}

export function markSeen(userId: number, keys: readonly string[]): void {
  const layout = readLayout(userId);
  const seen = [...new Set([...(layout.seen ?? []), ...keys])].slice(-SEEN_MAX);
  write(userId, { ...layout, seen });
}
