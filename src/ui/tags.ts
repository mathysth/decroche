/**
 * Étiquettes des clients, chargées une fois pour toute l'interface. Communes à tous les comptes : une étiquette
 * créée depuis un client apparaît partout (liste, filtres, Réglages → Étiquettes).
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

/** Étiquettes connues d'un client, dans l'ordre alphabétique de la liste */
export function tagsOf(ids: readonly number[]): LeadTag[] {
  return tags.value.filter((tag) => ids.includes(tag.id));
}

/** Crée un tag (ou retrouve celui du même nom) et renvoie son identifiant */
export async function createTag(label: string): Promise<number> {
  // Un nouveau tag prend la couleur suivante de la palette
  const { color, background } = STATUS_PALETTE[tags.value.length % STATUS_PALETTE.length]!;
  const result = await api.post<{ tags: LeadTag[]; id: number }>('/tags', {
    label,
    color,
    background,
  });
  setTags(result.tags);
  return result.id;
}
