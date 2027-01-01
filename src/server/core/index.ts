/**
 * The core seen from the server. A module shipped with the application calls it directly; a module written in the
 * application goes through the same methods, with the permissions an administrator gave it.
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
