/**
 * Réglages déclarés par un module dans son manifeste : l'application dessine le formulaire, vérifie et garde les
 * valeurs. Jamais de clé ni de mot de passe ici : tout le monde peut lire ces valeurs, un secret reste une variable
 * d'environnement. Fonctions pures, testées dans module-settings.spec.ts.
 */

export type ModuleSettingValue = string | number | boolean;
export type ModuleSettingValues = Record<string, ModuleSettingValue>;

interface Base {
  /** Lettres et chiffres ; ne change plus une fois publiée */
  key: string;
  label: string;
  /** Une phrase, seulement si le nom ne suffit pas */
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

/** La valeur remise au propre, ou undefined si elle ne convient pas */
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

/** Toutes les valeurs, celles de départ comprises ; une valeur gardée qui ne convient plus est oubliée */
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

/** Premier réglage refusé, à dire à la personne */
export const refusedSetting = (
  settings: readonly ModuleSetting[],
  values: Readonly<Record<string, unknown>>,
): ModuleSetting | null =>
  settings.find(
    (setting) =>
      values[setting.key] !== undefined &&
      acceptSetting(setting, values[setting.key]) === undefined,
  ) ?? null;
