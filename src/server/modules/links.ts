/** What modules say to each other on the server side: notify, ask, complete */
import {
  ownerOf,
  type HookContext,
  type HookValue,
  type ModuleEvent,
  type ModuleEventName,
} from '../../shared/module-links.js';
import { queueEvent } from './queue.js';
import { registeredModules } from './registered.js';
import { activeModules, isModuleActive, safely } from './registry.js';

/** Notifies the other modules, once the action is finished. No effect if the announcing module is off. */
export function emit<N extends ModuleEventName>(
  name: N,
  event: { leadId?: number | null; data: DecrocheEvents[N] },
): void {
  const id = ownerOf(name);
  const owner = registeredModules().find(({ manifest }) => manifest.id === id);
  if (!owner?.manifest.events?.some((declared) => declared.name === name))
    throw new Error(`Événement « ${name} » : ajoute-le à \`events\` dans le manifeste du module.`);
  if (isModuleActive(id))
    queueEvent(name, (event.leadId ?? null) as ModuleEvent<N>['leadId'], event.data);
}

/** The function lent by another module, or null if it is off or absent. To be requested every time. */
export function service<N extends keyof DecrocheServices>(name: N): DecrocheServices[N] | null {
  const owner = activeModules().find(({ manifest }) => manifest.id === ownerOf(name));
  return owner?.services?.[name] ?? null;
}

/** Passes a value through the turned-on modules, one after another. One that fails is skipped. */
export function runHook<N extends keyof DecrocheHooks>(
  name: N,
  value: HookValue<DecrocheHooks[N]>,
  context: HookContext<DecrocheHooks[N]>,
): HookValue<DecrocheHooks[N]> {
  return activeModules().reduce((current, module) => {
    const complete = module.hooks?.[name];
    return complete
      ? (safely(module, () => complete(current, context), current) ?? current)
      : current;
  }, value);
}
