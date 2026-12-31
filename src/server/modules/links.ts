/** Ce que les modules se disent entre eux côté serveur : prévenir, demander, compléter */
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

/** Prévient les autres modules, une fois l'action finie. Sans effet si le module qui annonce est éteint. */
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

/** La fonction prêtée par un autre module, ou null s'il est éteint ou absent. À demander à chaque fois. */
export function service<N extends keyof DecrocheServices>(name: N): DecrocheServices[N] | null {
  const owner = activeModules().find(({ manifest }) => manifest.id === ownerOf(name));
  return owner?.services?.[name] ?? null;
}

/** Fait passer une valeur par les modules allumés, l'un après l'autre. Celui qui se trompe est sauté. */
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
