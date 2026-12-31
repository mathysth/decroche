/**
 * Événements en attente. Ils partent une fois l'action finie, jamais pendant : un module lent ou en panne ne retarde ni
 * n'annule rien. Une transaction annulée retire les siens (db/index.ts).
 */
import type { CoreEventName, ModuleEvent, ModuleEventName } from '../../shared/module-links.js';

const pending: ModuleEvent[] = [];
let deliver: ((event: ModuleEvent) => void) | null = null;
let scheduled = false;

export function setEventDelivery(next: ((event: ModuleEvent) => void) | null): void {
  deliver = next;
}

export function queueEvent<N extends ModuleEventName>(
  name: N,
  leadId: ModuleEvent<N>['leadId'],
  data: DecrocheEvents[N],
): void {
  // Aucun module à prévenir : rien à garder
  if (!deliver) return;
  pending.push({ name, leadId, at: new Date().toISOString(), data } as ModuleEvent);
  if (scheduled) return;
  scheduled = true;
  setImmediate(() => {
    scheduled = false;
    for (const event of pending.splice(0)) deliver?.(event);
  });
}

/** Du noyau */
export function emitModuleEvent<N extends CoreEventName>(
  name: N,
  leadId: ModuleEvent<N>['leadId'],
  data: DecrocheEvents[N],
): void {
  queueEvent(name, leadId, data);
}

export const eventMark = (): number => pending.length;
export function dropEventsSince(mark: number): void {
  pending.length = Math.min(pending.length, mark);
}
