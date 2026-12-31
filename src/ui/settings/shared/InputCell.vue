<script setup lang="ts">
/**
 * Ligne de réglage avec un champ : Entrée, un clic ailleurs ou quitter la page enregistre ; Échap remet la valeur d'avant.
 * Une valeur refusée ne se perd jamais en silence : si la page n'est plus là pour le montrer, un message le dit.
 */
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { errorMessage } from '../../api';
import { uid } from '../../components/ui/popover';
import { toast } from '../../feedback';
import { quoted, tr } from '../../../shared/i18n';

const props = withDefaults(
  defineProps<{
    label: string;
    hint?: string;
    value: string;
    /** Écrit après le champ : « jours », « % » */
    unit?: string;
    type?: 'text' | 'time';
    inputmode?: 'text' | 'numeric' | 'decimal';
    maxlength?: number;
    /** Un nom plutôt qu'un nombre : champ large */
    wide?: boolean;
    /** Lance une erreur pour refuser : elle s'affiche sous le nom et la saisie reste */
    save: (text: string) => Promise<void>;
  }>(),
  { type: 'text', inputmode: 'numeric' },
);

const id = uid('setting');
const draft = ref(props.value);
const saving = ref(false);
const error = ref('');
let left = false;

function reset(): void {
  draft.value = props.value;
  error.value = '';
}
watch(() => props.value, reset);

async function commit(): Promise<void> {
  const text = draft.value.trim();
  if (saving.value) return;
  if (text === props.value) return reset();
  saving.value = true;
  try {
    await props.save(text);
    toast(tr('C’est noté'));
    // La valeur enregistrée peut s'écrire autrement que la saisie (« 20.0 » → « 20 »)
    await nextTick();
    reset();
  } catch (e) {
    error.value = errorMessage(e);
    if (left) tellRefusal();
  } finally {
    saving.value = false;
  }
}

function tellRefusal(): void {
  toast(
    tr('{setting} n’a pas changé. {reason}', {
      setting: quoted(props.label),
      reason: error.value,
    }),
    'danger',
  );
}
onBeforeUnmount(() => {
  left = true;
  if (error.value) tellRefusal();
  else void commit();
});
</script>

<template>
  <div class="cell">
    <div class="label">
      <label :for="id">{{ label }}</label>
      <small v-if="hint" :id="`${id}-hint`">{{ hint }}</small>
      <small v-if="error" :id="`${id}-error`" class="error" role="alert">{{ error }}</small>
    </div>
    <span class="control" :class="{ wide, time: type === 'time' }">
      <input
        :id="id"
        v-model="draft"
        :type="type"
        :inputmode="inputmode"
        :maxlength="maxlength"
        :readonly="saving"
        :aria-invalid="!!error || undefined"
        :aria-describedby="error ? `${id}-error` : hint ? `${id}-hint` : undefined"
        @keydown.enter.prevent="commit"
        @keydown.esc.stop="reset"
        @blur="commit"
      />
      <span v-if="unit" class="muted">{{ unit }}</span>
    </span>
  </div>
</template>

<style scoped>
.control {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--s2);
  max-width: 50%;
}

.control input {
  width: 88px;
}

.control.time input {
  width: 116px;
}

.control.wide {
  flex: 0 1 280px;
}

.control.wide input {
  width: 100%;
}

.label .error {
  color: var(--danger);
}
</style>
