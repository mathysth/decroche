<script setup lang="ts">
import { computed } from 'vue';

import { tr } from '../../../shared/i18n';
import {
  depositCents,
  isConcluded,
  SALE_STATUS_LABELS,
  SALE_STATUSES,
  type SaleStatus,
} from '../../../shared/sales';
import { formatShortCents } from '../../format';
import { latestDay } from '../../sales';
import RichTextEditor from '../ui/RichTextEditor.vue';
import UiField from '../UiField.vue';
import { readDeposit } from './sale-lines';

defineProps<{ onceCents: number }>();
const status = defineModel<SaleStatus>('status', { required: true });
const soldOn = defineModel<string>('soldOn', { required: true });
const deposit = defineModel<string>('deposit', { required: true });
const notes = defineModel<string>('notes', { required: true });
const share = computed(() => readDeposit(deposit.value));
</script>

<template>
  <UiField :label="tr('Où ça en est')" group>
    <div class="chips" role="group" :aria-label="tr('Où ça en est')">
      <button
        v-for="choice in SALE_STATUSES"
        :key="choice"
        type="button"
        class="chip sm"
        :aria-pressed="status === choice"
        @click="status = choice"
      >
        {{ SALE_STATUS_LABELS[choice] }}
      </button>
    </div>
  </UiField>
  <div class="fields">
    <UiField v-if="isConcluded(status)" :label="tr('Vendu le')">
      <input v-model="soldOn" type="date" :max="latestDay()" required />
    </UiField>
    <UiField
      v-if="onceCents"
      :label="tr('Acompte à la commande (%)')"
      :hint="
        share
          ? tr('Soit {amount}', {
              amount: formatShortCents(depositCents(onceCents, share)),
            })
          : undefined
      "
    >
      <input
        v-model="deposit"
        inputmode="numeric"
        maxlength="3"
        autocomplete="off"
        :aria-invalid="share === null"
      />
    </UiField>
  </div>
  <div class="sale-notes">
    <span>{{ tr('Notes (pour toi)') }}</span>
    <RichTextEditor v-model="notes" :label="tr('Notes (pour toi)')" :rows="2" :maxlength="5000" />
  </div>
</template>
