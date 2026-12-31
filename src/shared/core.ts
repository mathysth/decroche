/**
 * Le core : tout ce que l'application sait faire, sous un nom. Un module n'ajoute jamais sa propre façon de lire ou de
 * changer un client : il appelle le core, qui vérifie son droit, celui de la personne, et prévient les autres modules.
 * Les méthodes sont dans src/server/core/ ; leur description sert à la fois de vérification, de documentation et de
 * consignes à l'IA qui écrit un module.
 */

/** Ce qu'un module demande une fois, et qu'un administrateur accepte */
export const CORE_PERMISSIONS = [
  'clients:read',
  'clients:write',
  'sales:read',
  'sales:write',
  'calls:read',
  'calls:write',
  'team:read',
  'mail:read',
  'mail:write',
  'search:read',
  'search:run',
  'web',
  'ai',
] as const;
export type CorePermission = (typeof CORE_PERMISSIONS)[number];

/**
 * Lire ne change rien et ne fait rien sortir ; le reste s'accepte avant le premier essai. Une boîte e-mail est à une seule
 * personne : la lire s'accepte aussi.
 */
export const isReadOnly = (permission: CorePermission): boolean =>
  permission.endsWith(':read') && permission !== 'mail:read';

/** Ce qu'il faut pouvoir lire pour entendre un événement ; null : un module en annonce, à lui de ne rien y mettre de privé */
export function eventPermission(name: string): CorePermission | null {
  if (name === 'sale.changed') return 'sales:read';
  if (name === 'call.logged') return 'calls:read';
  if (name === 'find.finished') return 'search:read';
  return /^(?:lead|email)\./.test(name) ? 'clients:read' : null;
}

/** Une méthode telle que la documentation et l'IA la lisent */
export interface CoreMethodInfo {
  /** « clients.list » : s'appelle `core.clients.list({ … })` */
  name: string;
  about: string;
  permission: CorePermission | null;
  /** Ce qu'elle reçoit et ce qu'elle rend, écrits comme en TypeScript */
  input: string;
  returns: string;
}
