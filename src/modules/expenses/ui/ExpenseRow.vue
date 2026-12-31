<script setup lang="ts">
import { computed } from 'vue';

import { type MenuItem, UiCheckbox, UiMenu } from '../../../sdk/components';
import { BILLING_LABELS, formatShortCents, localDay, tr } from '../../../sdk/ui';

import type { Expense } from '../shared/expenses';
import { whenText } from './months';

const props = defineProps<{ expense: Expense; month: string; disabled: boolean }>();
const emit = defineEmits<{ include: [included: boolean]; select: [action: string] }>();

const canStop = computed(() => {
  const { frequency, startsOn, endsOn } = props.expense;
  const today = localDay();
  return frequency !== 'once' && startsOn <= today && (!endsOn || endsOn > today);
});
const actions = computed<MenuItem[]>(() => [
  { key: 'edit', label: tr('Modifier'), icon: 'edit' },
  ...(canStop.value ? [{ key: 'stop', label: tr('Arrêter'), icon: 'stop' } as const] : []),
  { key: 'delete', label: tr('Supprimer'), icon: 'trash', danger: true },
]);
</script>

<template>
  <li class="expense">
    <div class="name">
      <strong>{{ expense.name }}</strong>
      <span class="muted small">
        {{ [BILLING_LABELS[expense.frequency], whenText(expense, month)].join(' · ') }}
      </span>
    </div>
    <strong class="num amount">{{ formatShortCents(expense.amountCents) }}</strong>
    <UiCheckbox
      :model-value="expense.included"
      :disabled="disabled"
      :label="tr('Dans les totaux')"
      @update:model-value="emit('include', $event)"
    />
    <UiMenu
      :items="actions"
      :aria-label="tr('Autres actions')"
      :disabled="disabled"
      button-class="btn ghost icon sm"
      icon="more"
      align="end"
      @select="emit('select', $event)"
    />
  </li>
</template>

<style scoped>
.expense {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content max-content auto;
  align-items: center;
  gap: var(--s2) var(--s4);
  padding: var(--s3) 0;
  border-bottom: 1px solid var(--line);
}

.name {
  display: grid;
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .expense {
    grid-template-columns: minmax(0, 1fr) max-content;
  }

  .expense > :last-child {
    justify-self: end;
  }
}
</style>
