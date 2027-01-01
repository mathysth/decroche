/**
 * Statuses managed by the admin, loaded once for the whole interface: name, colors, behavior. The 8 original statuses
 * are used while the list is not loaded (same keys, same names, same colors).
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
/** Number of clients per status (Statuses page) */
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
  // Original name translated, admin-chosen name as is
  return trServer(statusDef(key)?.label ?? key);
}

/** Role of a status: base status or `libre` (an unknown key behaves like “To call”) */
export function roleOfKey(key: string): StatusRole {
  return statusDef(key)?.role ?? 'a_appeler';
}

/** Color of a status dot */
export function statusDot(key: string): string {
  const status = statusDef(key);
  return status ? dotOf(status) : 'var(--muted)';
}

/** Automatic status of a behavior: the one the app sets on its own */
export function statusFor(role: LeadStatus): string {
  return statuses.value.find((status) => status.role === role && status.automatic)?.key ?? role;
}
