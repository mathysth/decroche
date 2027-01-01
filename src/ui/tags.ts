/**
 * Client tags, loaded once for the whole interface. Shared by all accounts: a tag created from a client appears
 * everywhere (list, filters, Settings → Tags).
 */
import { ref } from 'vue';

import { STATUS_PALETTE } from '../shared/statuses';
import type { LeadTag } from '../shared/tags';
import { api } from './api';

export const tags = ref<LeadTag[]>([]);

export function setTags(list: LeadTag[]): void {
  tags.value = list;
}

export async function loadTags(): Promise<void> {
  setTags((await api.get<{ tags: LeadTag[] }>('/tags')).tags);
}

/** Known tags of a client, in the list's alphabetical order */
export function tagsOf(ids: readonly number[]): LeadTag[] {
  return tags.value.filter((tag) => ids.includes(tag.id));
}

/** Creates a tag (or finds the one with the same name) and returns its id */
export async function createTag(label: string): Promise<number> {
  // A new tag takes the next color in the palette
  const { color, background } = STATUS_PALETTE[tags.value.length % STATUS_PALETTE.length]!;
  const result = await api.post<{ tags: LeadTag[]; id: number }>('/tags', {
    label,
    color,
    background,
  });
  setTags(result.tags);
  return result.id;
}
