/**
 * Reading and writing settings (settings table). Read at every budget check: a change applies right away, without
 * restarting.
 */
import { DEFAULT_FOLLOW_UP_DELAYS } from '../../../shared/follow-up.js';
import type { AppSettings, SettingsResponse } from '../../../shared/types.js';
import { config } from '../../config.js';
import { db, nowIso, transaction } from '../../db/index.js';
import {
  DEFAULT_QUALIFICATION_THRESHOLD,
  LEGACY_EUR_KEYS,
  resolveSettings,
  SETTING_KEYS,
} from './schema.js';

/** Initial values: .env (MONTHLY_BUDGET_USD, DISCOVERY_MAX_USD_PER_SEARCH, USD_TO_EUR) or default values */
export function defaultSettings(): AppSettings {
  return {
    monthlyBudgetUsd: config.monthlyBudgetUsd,
    discoveryMaxUsdPerSearch: config.discoveryMaxUsdPerSearch,
    usdToEur: config.usdToEur,
    qualificationThreshold: DEFAULT_QUALIFICATION_THRESHOLD,
    displayCurrency: 'USD',
    ...DEFAULT_FOLLOW_UP_DELAYS,
  };
}

function storedRows(): Record<string, string> {
  const rows = db().prepare('SELECT key, value FROM settings').all() as {
    key: string;
    value: string;
  }[];
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export function settingsResponse(): SettingsResponse {
  const defaults = defaultSettings();
  const { values, stored } = resolveSettings(storedRows(), defaults);
  return { values, defaults, stored };
}

/** Effective values, read from the database on every call */
export function currentSettings(): AppSettings {
  return settingsResponse().values;
}

export type SettingsUpdate = { [K in keyof AppSettings]?: AppSettings[K] | null };

/** Saves the settings provided (already validated); null restores the initial value */
export function saveSettings(update: SettingsUpdate): void {
  transaction(() => {
    for (const key of SETTING_KEYS) {
      const value = update[key];
      if (value === undefined) continue;
      // The old key in euros must no longer take over after a change
      for (const [legacy, current] of Object.entries(LEGACY_EUR_KEYS))
        if (current === key) db().prepare('DELETE FROM settings WHERE key = ?').run(legacy);
      if (value === null) db().prepare('DELETE FROM settings WHERE key = ?').run(key);
      else
        db()
          .prepare(
            'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          )
          .run(key, String(value), nowIso());
    }
  });
}
