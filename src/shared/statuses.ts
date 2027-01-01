/**
 * Prospect statuses managed by the admin.
 *
 * Two kinds of statuses:
 * - the 8 base statuses (`LeadStatus`), which carry the app's logic (stages, call session, stopping
 *   emails) and which the app sets itself (call logged, email sent, account claimed…). They can be renamed and colored,
 *   not deleted;
 * - custom statuses created by the admin: a name and a color, with no effect. Their `role` is `libre`.
 */
import { LEAD_STATUSES, type LeadStatus } from './types.js';

export interface StatusDef {
  key: string;
  label: string;
  /** Text and dot color */
  color: string;
  /** Pill background */
  background: string;
  /** The base status itself, or `libre` for a status created by the admin */
  role: StatusRole;
  automatic: boolean;
  isDefault: boolean;
  position: number;
}

/** Role of a custom status: it triggers nothing */
export const FREE_ROLE = 'libre';
export type StatusRole = LeadStatus | typeof FREE_ROLE;

/** One of the 8 base statuses, cannot be deleted */
export function isBaseStatus(key: string): key is LeadStatus {
  return (LEAD_STATUSES as readonly string[]).includes(key);
}

/** Prospect moving forward: interested, or contacted by email. The link sent is tracked separately (`linkSentAt`). */
export function isEngaged(role: StatusRole): boolean {
  return role === 'interesse' || role === 'lien_envoye';
}

/**
 * “Call back” and “No answer” do not replace the status of a prospect moving forward. They stay interested, only their
 * callback date changes.
 */
export function keepsStatus(current: StatusRole, next: StatusRole): boolean {
  return isEngaged(current) && (next === 'rappeler' || next === 'pas_de_reponse');
}

/** What they think of the offer: only one opinion at a time */
const OPINIONS: readonly StatusRole[] = [
  'converti',
  'ne_plus_contacter',
  'pas_interesse',
  'interesse',
];
/**
 * A client carries as many statuses as needed: “Not interested” AND “Contacted by email”. The first in this order is
 * the main one, which decides what comes next (stage, calls, follow-ups). The others are shown and filterable.
 */
const STRENGTH: readonly StatusRole[] = [
  ...OPINIONS,
  'lien_envoye',
  'rappeler',
  'pas_de_reponse',
  FREE_ROLE,
  'a_appeler',
];
type RoleOf = (key: string) => StatusRole;
const strengthOf = (key: string, roleOf: RoleOf) => STRENGTH.indexOf(roleOf(key));

/** All their statuses, the main one first */
export function statusesOf(lead: { status: string; alsoStatuses: readonly string[] }): string[] {
  return [lead.status, ...lead.alsoStatuses];
}

/**
 * Ticks one more status. An opinion replaces the other; “To call” gives way to everything else, and starts from
 * scratch.
 */
export function addStatus(current: readonly string[], key: string, roleOf: RoleOf): string[] {
  const role = roleOf(key);
  if (role === 'a_appeler') return [key];
  const kept = current.filter(
    (other) =>
      other !== key &&
      roleOf(other) !== 'a_appeler' &&
      !(OPINIONS.includes(role) && OPINIONS.includes(roleOf(other))),
  );
  return [...kept, key].sort((a, b) => strengthOf(a, roleOf) - strengthOf(b, roleOf));
}

/** Unticks a status; `fallback` when none is left */
export function removeStatus(current: readonly string[], key: string, fallback: string): string[] {
  const left = current.filter((other) => other !== key);
  return left.length ? left : [fallback];
}

/**
 * The main one moves to `next` (call logged, card moved): what stays true alongside. Whatever would come before it goes
 * away, otherwise “Interested” would come back after a deliberate step back.
 */
export function keptBeside(current: readonly string[], next: string, roleOf: RoleOf): string[] {
  if (roleOf(next) === 'a_appeler') return [];
  return addStatus(current, next, roleOf).filter(
    (key) => key !== next && strengthOf(key, roleOf) >= strengthOf(next, roleOf),
  );
}

/** Colors offered for a status (text, background) */
export const STATUS_PALETTE: { color: string; background: string }[] = [
  { color: '#2a628f', background: '#e4eff9' },
  { color: '#0d6b74', background: '#ddf1f2' },
  { color: '#1f7a4a', background: '#e2f3e9' },
  { color: '#ffffff', background: '#217a4b' },
  { color: '#92590a', background: '#fbf0dc' },
  { color: '#9a3f0c', background: '#fde9dc' },
  { color: '#a12626', background: '#fbe7e7' },
  { color: '#8a2c6f', background: '#f8e5f2' },
  { color: '#5b3fa0', background: '#ece7f8' },
  { color: '#56636f', background: '#eceff2' },
  { color: '#6b6f75', background: '#f0f0f1' },
  { color: '#ffffff', background: '#2b3138' },
];

export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Colors set when the database is created. As long as the admin has not touched them, the interface uses those of the
 * style guide.
 */
export const ORIGINAL_COLORS: Record<LeadStatus, [string, string]> = {
  a_appeler: ['#2a628f', '#e4eff9'],
  pas_de_reponse: ['#56636f', '#eceff2'],
  rappeler: ['#92590a', '#fbf0dc'],
  interesse: ['#1f7a4a', '#e2f3e9'],
  lien_envoye: ['#0d6b74', '#ddf1f2'],
  converti: ['#ffffff', '#0f5a32'],
  pas_interesse: ['#6b6f75', '#f0f0f1'],
  ne_plus_contacter: ['#a12626', '#fbe7e7'],
};

/** Original color of a base status, and the dot the style guide gives it instead */
export function originalColor(
  key: string,
): { color: string; background: string; dot: string } | null {
  const [color, background] = ORIGINAL_COLORS[key as LeadStatus] ?? [];
  if (!color || !background) return null;
  return { color, background, dot: `var(--st-${key})` };
}

/** Dot color (a status with white text on a solid background takes the color of its background) */
export function dotOf({ key, color, background }: StatusDef): string {
  const original = originalColor(key);
  if (color === original?.color && background === original.background) return original.dot;
  return color.toLowerCase() === '#ffffff' ? background : color;
}
