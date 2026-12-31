/**
 * Statuts gérés par l'admin, chargés une fois pour toute l'interface : nom, couleurs, comportement.
 * Les 8 statuts d'origine servent tant que la liste n'est pas chargée (même clés, mêmes noms, mêmes couleurs).
 */
import { computed, ref } from 'vue';

import { trServer } from '../shared/i18n';
import type { StatusDef, StatusRole } from '../shared/statuses';
import { LEAD_STATUS_LABELS, LEAD_STATUSES, type LeadStatus } from '../shared/types';
import { api } from './api';

/** Couleurs posées à la création de la base. Tant que l'admin n'y a pas touché, l'interface prend celles de la charte. */
const ORIGINAL_COLORS: Record<LeadStatus, [string, string]> = {
  a_appeler: ['#2a628f', '#e4eff9'],
  pas_de_reponse: ['#56636f', '#eceff2'],
  rappeler: ['#92590a', '#fbf0dc'],
  interesse: ['#1f7a4a', '#e2f3e9'],
  lien_envoye: ['#0d6b74', '#ddf1f2'],
  compte_repris: ['#ffffff', '#217a4b'],
  pas_interesse: ['#6b6f75', '#f0f0f1'],
  ne_plus_contacter: ['#a12626', '#fbe7e7'],
};

const FALLBACK: StatusDef[] = LEAD_STATUSES.map((key, position) => ({
  key,
  label: LEAD_STATUS_LABELS[key],
  color: ORIGINAL_COLORS[key][0],
  background: ORIGINAL_COLORS[key][1],
  role: key,
  automatic: true,
  isDefault: key === 'a_appeler',
  position,
}));

const loaded = ref<StatusDef[] | null>(null);
/** Nombre de clients par statut (page Statuts) */
export const statusCounts = ref<Record<string, number>>({});

export const statuses = computed<StatusDef[]>(() => loaded.value ?? FALLBACK);

export function setStatuses(payload: {
  statuses: StatusDef[];
  counts: Record<string, number>;
}): void {
  loaded.value = payload.statuses;
  statusCounts.value = payload.counts;
}

export async function loadStatuses(): Promise<void> {
  setStatuses(
    await api.get<{ statuses: StatusDef[]; counts: Record<string, number> }>('/statuses'),
  );
}

export function statusDef(key: string): StatusDef | null {
  return statuses.value.find((status) => status.key === key) ?? null;
}

export function statusLabel(key: string): string {
  // Nom d'origine traduit, nom choisi par l'admin tel quel
  return trServer(statusDef(key)?.label ?? key);
}

/** Rôle d'un statut : statut de base ou `libre` (une clé inconnue se comporte comme « À appeler ») */
export function roleOfKey(key: string): StatusRole {
  return statusDef(key)?.role ?? 'a_appeler';
}

/** Couleur d'origine d'un statut de base, et le point que la charte lui donne à la place */
export function originalColor(
  key: string,
): { color: string; background: string; dot: string } | null {
  const [color, background] = ORIGINAL_COLORS[key as LeadStatus] ?? [];
  if (!color || !background) return null;
  return { color, background, dot: `var(--st-${key})` };
}

/** Couleur du point (un statut en texte blanc sur fond plein prend la couleur de son fond) */
export function statusDot(key: string): string {
  const status = statusDef(key);
  if (!status) return 'var(--muted)';
  const original = originalColor(key);
  if (status.color === original?.color && status.background === original.background)
    return original.dot;
  return status.color.toLowerCase() === '#ffffff' ? status.background : status.color;
}

/** Statut automatique d'un comportement : celui que l'application pose d'elle-même */
export function statusFor(role: LeadStatus): string {
  return statuses.value.find((status) => status.role === role && status.automatic)?.key ?? role;
}
