/**
 * The core: everything the app can do, under one name. A module never adds its own way of reading or changing a client:
 * it calls the core, which checks its permission and the person's, and notifies the other modules. The methods are in
 * src/server/core/; their description serves as validation, documentation and instructions to the AI that writes a
 * module.
 */

/** What a module asks for once, and an administrator accepts */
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
 * Reading changes nothing and sends nothing out; the rest has to be accepted before the first try. An email mailbox
 * belongs to a single person: reading it has to be accepted too.
 */
export const isReadOnly = (permission: CorePermission): boolean =>
  permission.endsWith(':read') && permission !== 'mail:read';

/**
 * What you must be able to read to hear an event; null: a module announces some, it's up to it not to put anything
 * private in them
 */
export function eventPermission(name: string): CorePermission | null {
  if (name === 'sale.changed') return 'sales:read';
  if (name === 'call.logged') return 'calls:read';
  if (name === 'find.finished') return 'search:read';
  return /^(?:lead|email)\./.test(name) ? 'clients:read' : null;
}

/** A method as the documentation and the AI read it */
export interface CoreMethodInfo {
  /** “clients.list”: called as `core.clients.list({ … })` */
  name: string;
  about: string;
  permission: CorePermission | null;
  /** What it takes and what it returns, written as in TypeScript */
  input: string;
  returns: string;
}
