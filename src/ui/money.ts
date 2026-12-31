/**
 * Monnaie d'affichage partagée par toutes les vues. Les montants arrivent du serveur en dollars ; ils sont
 * affichés en dollars ou en euros selon le réglage, avec un seul formateur (formatMoney dans format.ts).
 */
import { computed, ref } from 'vue';

import { CURRENCY_SYMBOLS, type MoneyDisplay } from '../shared/money';
import type { SettingsResponse } from '../shared/types';
import { api } from './api';

export const moneyDisplay = ref<MoneyDisplay>({ displayCurrency: 'USD', usdToEur: 0.92 });

/** « $ » ou « € », pour les libellés des champs */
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
    // serveur arrêté : on garde les dollars
  }
}
