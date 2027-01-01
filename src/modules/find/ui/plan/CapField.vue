<script setup lang="ts">
/** Maximum spend of a search. Empty: the cap from the settings. Committed on leaving the field or pressing Enter. */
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
  /** In dollars; null: the cap from the settings */
  modelValue: number | null;
  /** Cap from the settings, shown when the field is empty */
  usualUsd: number | null;
  /** Replaces the usual explanation */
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
