/**
 * Pending events. They go out once the action is finished, never during it: a slow or broken module delays and cancels
 * nothing. A rolled-back transaction removes its own (db/index.ts).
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
  // No module to notify: nothing to keep
  if (!deliver) return;
  pending.push({ name, leadId, at: new Date().toISOString(), data } as ModuleEvent);
  if (scheduled) return;
  scheduled = true;
  setImmediate(() => {
    scheduled = false;
    for (const event of pending.splice(0)) deliver?.(event);
  });
}

/** From the core */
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
