<script setup lang="ts">
/** Dépense maximale d'une recherche. Vide : le plafond des réglages. Rendue en quittant le champ ou avec Entrée. */
import { ref, watch } from 'vue';

import { UiField } from '../../../../sdk/components';
import {
  amountInputValue,
  currencySymbol,
  displayToUsd,
  formatMoney,
  moneyDisplay,
  parseAmount,
  tr,
} from '../../../../sdk/ui';

const MIN_USD = 0.1;
const MAX_USD = 1000;

const props = defineProps<{
  /** En dollars ; null : le plafond des réglages */
  modelValue: number | null;
  /** Plafond des réglages, montré quand le champ est vide */
  usualUsd: number | null;
  /** Remplace l'explication habituelle */
  hint?: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [usd: number | null] }>();

const text = ref('');
const wrong = ref(false);
watch(
  [() => props.modelValue, moneyDisplay],
  () => {
    text.value =
      props.modelValue === null ? '' : amountInputValue(props.modelValue, moneyDisplay.value);
    wrong.value = false;
  },
  { immediate: true },
);

function save(): void {
  const amount = text.value.trim() ? parseAmount(text.value) : null;
  const usd =
    amount === null ? null : Math.round(displayToUsd(amount, moneyDisplay.value) * 100) / 100;
  wrong.value =
    (usd === null && !!text.value.trim()) || (usd !== null && (usd < MIN_USD || usd > MAX_USD));
  if (!wrong.value && usd !== props.modelValue) emit('update:modelValue', usd);
}
</script>

<template>
  <UiField
    :label="tr('Dépense maximum ({currency})', { currency: currencySymbol })"
    :hint="
      wrong
        ? undefined
        : (hint ?? tr('Je m’arrête quand j’y arrive. Tu peux la changer pendant que je cherche.'))
    "
  >
    <input
      v-model="text"
      type="text"
      inputmode="decimal"
      :placeholder="usualUsd === null ? '' : amountInputValue(usualUsd, moneyDisplay)"
      :aria-invalid="wrong || undefined"
      @change="save"
      @keydown.enter.prevent="save"
    />
    <span v-if="wrong" class="small danger-text" role="alert">{{
      tr('Mets un montant entre {min} et {max}.', {
        min: formatMoney(MIN_USD),
        max: formatMoney(MAX_USD),
      })
    }}</span>
  </UiField>
</template>
