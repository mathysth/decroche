/**
 * Ce que les modules se disent entre eux. Un nom s'écrit toujours « <module>.<nom> », et se décrit dans le
 * dossier `shared/` du module, sans import ni inscription :
 *
 *   declare global {
 *     interface DecrocheEvents { 'find.accepted': { itemId: number } }
 *   }
 *
 * Celui qui s'en sert recopie la ligne chez lui : TypeScript refuse deux descriptions différentes, et chacun des deux
 * dossiers se retire sans casser l'autre. Guide : docs/modules/communication.md.
 */

export type EventData = Record<string, string | number | boolean | null>;

declare global {
  /** Ce qui vient de se passer : `on` pour écouter, `emit` pour prévenir */
  interface DecrocheEvents {
    'lead.created': { source: string };
    'lead.updated': Record<string, never>;
    'lead.status_changed': { status: string };
    /** Il dit non : après un appel, par e-mail, ou d'après toi. `note` : ce qu'on a noté ; null sans note, ou si l'IA ne doit pas la lire */
    'lead.refused': {
      source: string;
      callId: number | null;
      eventId: number | null;
      note: string | null;
    };
    /** On a annulé ce geste : l'appel et la note de `lead.refused` n'existent plus */
    'lead.unrefused': { callId: number | null; eventId: number | null };
    /** Supprimé, récupérable 30 jours : garde ce que tu sais de lui */
    'lead.trashed': Record<string, never>;
    'lead.restored': Record<string, never>;
    /** Effacé pour de bon */
    'lead.deleted': Record<string, never>;
    'call.logged': { outcome: string };
    'email.sent': { kind: string; subject: string | null };
    'email.replied': Record<string, never>;
    /** Vente, paiement, devis, ou ce qu'un module y ajoute. `action` : la même que dans le journal */
    'sale.changed': { saleId: number; action: string };
  }
  /** Fonctions qu'un module prête aux autres côté serveur : `service('<module>.<nom>')` */
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DecrocheServices {}
  /** Les mêmes, dans l'interface */
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DecrocheUiServices {}
  /** Valeurs qu'un module laisse compléter par les autres : `{ value: …; context: … }` */
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DecrocheHooks {}
}

/** Annoncés par le noyau. Les autres sont annoncés par un module. */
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
  /** Null : une vente dont le client est effacé, ou l'événement d'un module qui ne concerne aucun client */
  leadId: N extends Exclude<CoreEventName, 'sale.changed'> ? number : number | null;
  at: string;
  data: DecrocheEvents[N];
}
export type ModuleListeners = {
  [N in ModuleEventName]?: (event: ModuleEvent<N>) => void | Promise<void>;
};

type HookValue<H> = H extends { value: infer V } ? V : never;
type HookContext<H> = H extends { context: infer C } ? C : undefined;
/** Rend la valeur complétée ; ne rien rendre la laisse telle quelle */
export type ModuleHooks = {
  [N in keyof DecrocheHooks]?: (
    value: HookValue<DecrocheHooks[N]>,
    context: HookContext<DecrocheHooks[N]>,
  ) => HookValue<DecrocheHooks[N]> | void;
};
export type { HookContext, HookValue };

/** « find.accepted » → « find » */
export const ownerOf = (name: string): string => name.slice(0, name.indexOf('.'));
const LINK_NAME = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9_]*$/;
/** Ce que le module `id` donne aux autres porte son nom : la raison de le refuser, ou null */
export function linkProblem(id: string, names: readonly string[]): string | null {
  const wrong = names.find((name) => !LINK_NAME.test(name) || ownerOf(name) !== id);
  return wrong === undefined ? null : `« ${wrong} » doit s’écrire « ${id}.nom_en_minuscules ».`;
}
