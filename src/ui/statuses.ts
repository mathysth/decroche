/**
 * Statuts gérés par l'admin, chargés une fois pour toute l'interface : nom, couleurs, comportement.
 * Les 8 statuts d'origine servent tant que la liste n'est pas chargée (même clés, mêmes noms, mêmes couleurs).
 */
import { computed, ref } from 'vue';

import { trServer } from '../shared/i18n';
import { dotOf, ORIGINAL_COLORS, type StatusDef, type StatusRole } from '../shared/statuses';
import { LEAD_STATUS_LABELS, LEAD_STATUSES, type LeadStatus } from '../shared/types';
import { api } from './api';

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

/** Couleur du point d'un statut */
export function statusDot(key: string): string {
  const status = statusDef(key);
  return status ? dotOf(status) : 'var(--muted)';
}

/** Statut automatique d'un comportement : celui que l'application pose d'elle-même */
export function statusFor(role: LeadStatus): string {
  return statuses.value.find((status) => status.role === role && status.automatic)?.key ?? role;
}
