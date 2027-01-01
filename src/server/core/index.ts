/**
 * Le core vu du serveur. Un module livré avec l'application l'appelle directement ; un module écrit dans l'application passe
 * par les mêmes méthodes, avec les droits qu'un administrateur lui a donnés.
 */
import type { CoreMethodInfo } from '../../shared/core.js';
import { callMethod, methodInfo, type CoreCaller, type CoreMethod } from './method.js';
import { CORE_METHODS } from './methods.js';

export { callMethod, defineMethod, MAX_LIST, methodInfo } from './method.js';
export type { CoreCaller, CoreMethod } from './method.js';
export { CORE_METHODS } from './methods.js';

const byName: ReadonlyMap<string, CoreMethod> = new Map(
  CORE_METHODS.map((method) => [method.name, method]),
);

/** `callCore('clients.list', { search: 'péniche' }, caller)` */
export const callCore = (name: string, input: unknown, caller: CoreCaller): Promise<unknown> =>
  callMethod(byName, name, input, caller);

export const coreMethodsInfo = (): CoreMethodInfo[] => CORE_METHODS.map(methodInfo);
