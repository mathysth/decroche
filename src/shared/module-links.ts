/**
 * What modules say to each other. A name is always written “<module>.<name>”, and is described in the module's
 * `shared/` folder, with no import or registration:
 *
 *   declare global {
 *     interface DecrocheEvents { 'find.accepted': { itemId: number } }
 *   }
 *
 * The module that uses it copies the line into its own code: TypeScript refuses two different descriptions, and each of
 * the two folders can be removed without breaking the other. Guide: docs/modules/communication.md.
 */

export type EventData = Record<string, string | number | boolean | null>;

declare global {
  /** What just happened: `on` to listen, `emit` to notify */
  interface DecrocheEvents {
    'lead.created': { source: string };
    'lead.updated': Record<string, never>;
    'lead.status_changed': { status: string };
    /**
     * They said no: after a call, by email, or in your view. `note`: what was noted; null with no note, or if the AI
     * must not read it
     */
    'lead.refused': {
      source: string;
      callId: number | null;
      eventId: number | null;
      note: string | null;
    };
    /** This action was undone: the call and the note of `lead.refused` no longer exist */
    'lead.unrefused': { callId: number | null; eventId: number | null };
    /** Deleted, recoverable for 30 days: keep what you know about them */
    'lead.trashed': Record<string, never>;
    'lead.restored': Record<string, never>;
    /** Erased for good */
    'lead.deleted': Record<string, never>;
    'call.logged': { outcome: string };
    'email.sent': { kind: string; subject: string | null };
    'email.replied': Record<string, never>;
    /** Sale, payment, quote, or what a module adds to it. `action`: the same as in the audit log */
    'sale.changed': { saleId: number; action: string };
  }
  /** Functions a module lends to others on the server side: `service('<module>.<nom>')` */
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DecrocheServices {}
  /** The same, in the interface */
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DecrocheUiServices {}
  /** Values a module lets others complete: `{ value: …; context: … }` */
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DecrocheHooks {}
}

/** Announced by the core. The others are announced by a module. */
export const CORE_EVENTS = [
  'lead.created',
  'lead.updated',
  'lead.status_changed',
  'lead.refused',
  'lead.unrefused',
  'lead.trashed',
  'lead.restored',
  'lead.deleted',
  'call.logged',
  'email.sent',
  'email.replied',
  'sale.changed',
] as const;
export type CoreEventName = (typeof CORE_EVENTS)[number];
export type ModuleEventName = keyof DecrocheEvents;

export interface ModuleEvent<N extends ModuleEventName = ModuleEventName> {
  name: N;
  /** Null: a sale whose client is erased, or the event of a module that concerns no client */
  leadId: N extends Exclude<CoreEventName, 'sale.changed'> ? number : number | null;
  at: string;
  data: DecrocheEvents[N];
}
export type ModuleListeners = {
  [N in ModuleEventName]?: (event: ModuleEvent<N>) => void | Promise<void>;
};

type HookValue<H> = H extends { value: infer V } ? V : never;
type HookContext<H> = H extends { context: infer C } ? C : undefined;
/** Returns the completed value; returning nothing leaves it as is */
export type ModuleHooks = {
  [N in keyof DecrocheHooks]?: (
    value: HookValue<DecrocheHooks[N]>,
    context: HookContext<DecrocheHooks[N]>,
  ) => HookValue<DecrocheHooks[N]> | void;
};
export type { HookContext, HookValue };

/** “find.accepted” → “find” */
export const ownerOf = (name: string): string => name.slice(0, name.indexOf('.'));
const LINK_NAME = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9_]*$/;
/** What module `id` gives to others carries its name: the reason to refuse it, or null */
export function linkProblem(id: string, names: readonly string[]): string | null {
  const wrong = names.find((name) => !LINK_NAME.test(name) || ownerOf(name) !== id);
  return wrong === undefined ? null : `« ${wrong} » doit s’écrire « ${id}.nom_en_minuscules ».`;
}
