/**
 * Display currency shared by all views. Amounts arrive from the server in dollars; they are shown in dollars or euros
 * depending on the setting, with a single formatter (formatMoney in format.ts).
 */
import { computed, ref } from 'vue';

import { CURRENCY_SYMBOLS, type MoneyDisplay } from '../shared/money';
import type { SettingsResponse } from '../shared/types';
import { api } from './api';

export const moneyDisplay = ref<MoneyDisplay>({ displayCurrency: 'USD', usdToEur: 0.92 });

/** “$” or “€”, for field labels */
export const currencySymbol = computed(() => CURRENCY_SYMBOLS[moneyDisplay.value.displayCurrency]);

export function applyMoneyDisplay(response: SettingsResponse): void {
  moneyDisplay.value = {
    displayCurrency: response.values.displayCurrency,
    usdToEur: response.values.usdToEur,
  };
}

export async function loadMoneyDisplay(): Promise<void> {
  try {
    applyMoneyDisplay(await api.get<SettingsResponse>('/settings'));
  } catch {
    // server stopped: we keep dollars
  }
}
