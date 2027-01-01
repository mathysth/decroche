/** Module settings, declared in their manifest and kept in the settings table (key “module.<id>”) */
import {
  refusedSetting,
  settingValues,
  type ModuleSettingValues,
} from '../../shared/module-settings.js';
import { readSetting, writeSetting } from '../db/settings.js';
import { AppError, NotFoundError } from '../lib/errors.js';
import { registeredModules } from './registered.js';

const keyOf = (id: string) => `module.${id}`;

function saved(id: string): Record<string, unknown> {
  try {
    const value = JSON.parse(readSetting(keyOf(id)) ?? '{}') as unknown;
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
const declared = (id: string) =>
  registeredModules().find(({ manifest }) => manifest.id === id)?.manifest.settings ?? [];

/** Current values, including starting ones */
export const moduleSettings = <T = ModuleSettingValues>(id: string): T =>
  settingValues(declared(id), saved(id)) as T;

/** Changes what is given; the rest keeps its value */
export function saveModuleSettings(id: string, values: Readonly<Record<string, unknown>>): void {
  const settings = declared(id);
  if (!settings.length) throw new NotFoundError('Ce module n’a pas de réglage.');
  const refused = refusedSetting(settings, values);
  if (refused) throw new AppError(`« ${refused.label} » : cette valeur ne convient pas.`);
  writeSetting(
    keyOf(id),
    JSON.stringify(settingValues(settings, { ...moduleSettings(id), ...values })),
  );
}
