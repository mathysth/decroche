<script setup>
import { computed } from 'vue';
import { money, t, today } from 'decroche';

import { whenText } from '../texts.js';

const props = defineProps({ expense: Object, month: String, disabled: Boolean });
const emit = defineEmits(['include', 'select']);

const canStop = computed(() => {
  const { frequency, startsOn, endsOn } = props.expense;
  return frequency !== 'once' && startsOn <= today() && (!endsOn || endsOn > today());
});
const actions = computed(() => [
  { key: 'edit', label: t('Modifier'), icon: 'edit' },
  ...(canStop.value ? [{ key: 'stop', label: t('Arrêter'), icon: 'stop' }] : []),
  { key: 'delete', label: t('Supprimer'), icon: 'trash', danger: true },
]);
</script>

<template>
  <li class="expense">
    <div class="name">
      <strong>{{ expense.name }}</strong>
      <span class="muted small">
        {{ whenText(expense, month) }}
      </span>
    </div>
    <strong class="num">{{ money(expense.amountCents) }}</strong>
    <Checkbox
      :model-value="expense.included"
      :disabled="disabled"
      :label="t('Dans les totaux')"
      @update:model-value="emit('include', $event)"
    />
    <Menu
      :items="actions"
      :aria-label="t('Autres actions')"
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
