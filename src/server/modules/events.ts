/** Remise des événements aux modules allumés : code du module d'abord, puis modules distants */
import { activeModules, isModuleActive } from './registry.js';
import { CORE_EVENTS, type ModuleEvent } from '../../shared/module-links.js';
import { registeredModules } from './registered.js';
import { setEventDelivery } from './queue.js';
import { notifyRemotes } from './remote.js';

/** Ce que tu notes d'un client ne sort jamais d'ici */
const withoutNote = (event: ModuleEvent): ModuleEvent =>
  'note' in event.data ? ({ ...event, data: { ...event.data, note: null } } as ModuleEvent) : event;

/** Un module distant reçoit ce que le noyau annonce, et ce qu'un module a choisi de lui dire */
const goesOutside = (name: string): boolean =>
  (CORE_EVENTS as readonly string[]).includes(name) ||
  registeredModules().some(({ manifest }) =>
    manifest.events?.some((event) => event.name === name && event.remote),
  );

export function startModules(log: (message: string) => void): void {
  setEventDelivery((event) => {
    for (const module of activeModules()) {
      const listeners = [module.on?.[event.name], module.onAny].filter(
        (listener) => listener !== undefined,
      ) as ((event: ModuleEvent) => void | Promise<void>)[];
      if (!listeners.length) continue;
      // Éteint par un autre module entre-temps
      if (!isModuleActive(module.manifest.id)) continue;
      for (const listener of listeners)
        Promise.resolve()
          .then(() => listener(event))
          .catch((error: unknown) =>
            console.error(`[decroche] Module « ${module.manifest.id} », ${event.name}`, error),
          );
    }
    if (goesOutside(event.name)) void notifyRemotes(withoutNote(event));
  });
  for (const module of activeModules()) {
    try {
      module.start?.(log);
    } catch (error) {
      console.error(`[decroche] Module « ${module.manifest.id} » n'a pas démarré`, error);
    }
  }
}
