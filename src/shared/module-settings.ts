/**
 * Settings declared by a module in its manifest: the app draws the form, validates and keeps the values. Never a key or
 * password here: everyone can read these values, a secret stays an environment variable. Pure functions, tested in
 * module-settings.spec.ts.
 */

export type ModuleSettingValue = string | number | boolean;
export type ModuleSettingValues = Record<string, ModuleSettingValue>;

interface Base {
  /** Letters and digits; no longer changes once published */
  key: string;
  label: string;
  /** One sentence, only if the name isn't enough */
  help?: string;
}
export type ModuleSetting = Base &
  (
    | { type: 'text' | 'longtext'; default?: string; placeholder?: string; maxLength?: number }
    | { type: 'number'; default: number; min?: number; max?: number; unit?: string }
    | { type: 'boolean'; default: boolean }
    | {
        type: 'choice';
        default: string;
        choices: readonly { value: string; label: string }[];
      }
  );

const TEXT_MAX = { text: 300, longtext: 4000 };
export const textMax = (setting: ModuleSetting & { type: 'text' | 'longtext' }): number =>
  setting.maxLength ?? TEXT_MAX[setting.type];

const initial = (setting: ModuleSetting): ModuleSettingValue => setting.default ?? '';

/** The cleaned-up value, or undefined if it isn't suitable */
export function acceptSetting(
  setting: ModuleSetting,
  value: unknown,
): ModuleSettingValue | undefined {
  switch (setting.type) {
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined;
    case 'number':
      return typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= (setting.min ?? -Infinity) &&
        value <= (setting.max ?? Infinity)
        ? value
        : undefined;
    case 'choice':
      return setting.choices.some((choice) => choice.value === value)
        ? (value as string)
        : undefined;
    default: {
      if (typeof value !== 'string') return undefined;
      const text = value.trim();
      return text.length <= textMax(setting) ? text : undefined;
    }
  }
}

/** All the values, starting ones included; a kept value that is no longer suitable is forgotten */
export function settingValues(
  settings: readonly ModuleSetting[] = [],
  saved: Readonly<Record<string, unknown>> = {},
): ModuleSettingValues {
  return Object.fromEntries(
    settings.map((setting) => [
      setting.key,
      acceptSetting(setting, saved[setting.key]) ?? initial(setting),
    ]),
  );
}

/** First refused setting, to tell the person */
export const refusedSetting = (
  settings: readonly ModuleSetting[],
  values: Readonly<Record<string, unknown>>,
): ModuleSetting | null =>
  settings.find(
    (setting) =>
      values[setting.key] !== undefined &&
      acceptSetting(setting, values[setting.key]) === undefined,
  ) ?? null;
