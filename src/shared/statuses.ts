/**
 * Statuts des prospects gérés par l'admin.
 *
 * Deux sortes de statuts :
 * - les 8 statuts de base (`LeadStatus`), qui portent la logique de l'appli (étapes, session d'appels, arrêt des
 *   e-mails) et que l'appli pose elle-même (appel noté, e-mail parti, compte repris…). On les renomme et on les colore,
 *   on ne les supprime pas ;
 * - les statuts libres créés par l'admin : un nom et une couleur, sans aucun effet. Leur `role` vaut `libre`.
 */
import { LEAD_STATUSES, type LeadStatus } from './types.js';

export interface StatusDef {
  key: string;
  label: string;
  /** Couleur du texte et du point */
  color: string;
  /** Fond de la pastille */
  background: string;
  /** Le statut de base lui-même, ou `libre` pour un statut créé par l'admin */
  role: StatusRole;
  automatic: boolean;
  isDefault: boolean;
  position: number;
}

/** Rôle d'un statut libre : il ne déclenche rien */
export const FREE_ROLE = 'libre';
export type StatusRole = LeadStatus | typeof FREE_ROLE;

/** Un des 8 statuts de base, non supprimable */
export function isBaseStatus(key: string): key is LeadStatus {
  return (LEAD_STATUSES as readonly string[]).includes(key);
}

/** Prospect qui avance : intéressé, ou contacté par e-mail. Le lien envoyé est à part (`linkSentAt`). */
export function isEngaged(role: StatusRole): boolean {
  return role === 'interesse' || role === 'lien_envoye';
}

/**
 * « Rappeler » et « Pas de réponse » ne remplacent pas le statut d'un prospect qui avance. Il reste
 * intéressé, seule la date de son rappel change.
 */
export function keepsStatus(current: StatusRole, next: StatusRole): boolean {
  return isEngaged(current) && (next === 'rappeler' || next === 'pas_de_reponse');
}

/** Ce qu'il pense de l'offre : un seul avis à la fois */
const OPINIONS: readonly StatusRole[] = [
  'converti',
  'ne_plus_contacter',
  'pas_interesse',
  'interesse',
];
/**
 * Un client porte autant de statuts qu'il faut : « Pas intéressé » ET « Contacté par e-mail ». Le premier de cet ordre
 * est le principal, celui qui décide de la suite (étape, appels, relances). Les autres sont affichés et filtrables.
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

/** Tous ses statuts, le principal d'abord */
export function statusesOf(lead: { status: string; alsoStatuses: readonly string[] }): string[] {
  return [lead.status, ...lead.alsoStatuses];
}

/** Coche un statut de plus. Un avis remplace l'autre ; « À appeler » s'efface devant tout le reste, et repart de zéro. */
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

/** Décoche un statut ; `fallback` quand il n'en reste aucun */
export function removeStatus(current: readonly string[], key: string, fallback: string): string[] {
  const left = current.filter((other) => other !== key);
  return left.length ? left : [fallback];
}

/**
 * Le principal passe à `next` (appel noté, carte déplacée) : ce qui reste vrai à côté. Ce qui passerait avant lui s'en va,
 * sinon « Intéressé » reviendrait après un retour en arrière voulu.
 */
export function keptBeside(current: readonly string[], next: string, roleOf: RoleOf): string[] {
  if (roleOf(next) === 'a_appeler') return [];
  return addStatus(current, next, roleOf).filter(
    (key) => key !== next && strengthOf(key, roleOf) >= strengthOf(next, roleOf),
  );
}

/** Couleurs proposées pour un statut (texte, fond) */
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

/** Couleurs posées à la création de la base. Tant que l'admin n'y a pas touché, l'interface prend celles de la charte. */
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

/** Couleur d'origine d'un statut de base, et le point que la charte lui donne à la place */
export function originalColor(
  key: string,
): { color: string; background: string; dot: string } | null {
  const [color, background] = ORIGINAL_COLORS[key as LeadStatus] ?? [];
  if (!color || !background) return null;
  return { color, background, dot: `var(--st-${key})` };
}

/** Couleur du point (un statut en texte blanc sur fond plein prend la couleur de son fond) */
export function dotOf({ key, color, background }: StatusDef): string {
  const original = originalColor(key);
  if (color === original?.color && background === original.background) return original.dot;
  return color.toLowerCase() === '#ffffff' ? background : color;
}
