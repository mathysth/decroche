<script setup lang="ts">
/** Dernière ligne d'une liste : on tape, Entrée ajoute, et le champ reste prêt pour le suivant */
import { nextTick, ref } from 'vue';

import { tr } from '../../../shared/i18n';

const props = defineProps<{
  label: string;
  maxlength: number;
  /** Rend faux si rien n'a été ajouté : la saisie reste */
  add: (text: string) => Promise<boolean>;
}>();

const field = ref<HTMLInputElement | null>(null);
const text = ref('');
const saving = ref(false);

async function submit(): Promise<void> {
  const value = text.value.trim();
  if (!value || saving.value) return;
  saving.value = true;
  try {
    if (await props.add(value)) text.value = '';
  } finally {
    saving.value = false;
  }
  await nextTick();
  field.value?.focus();
}
</script>

<template>
  <li class="cell">
    <form @submit.prevent="submit">
      <slot></slot>
      <input
        ref="field"
        v-model="text"
        :placeholder="label"
        :aria-label="label"
        :maxlength="maxlength"
        :readonly="saving"
      />
      <button type="submit" class="btn" :disabled="saving || !text.trim()">
        {{ tr('Ajouter') }}
      </button>
    </form>
  </li>
</template>

<style scoped>
form {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--s2);
  min-width: 0;
}
</style>
