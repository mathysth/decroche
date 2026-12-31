<script setup lang="ts">
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { QUOTE_TEXT_LIMITS, type QuoteTextField } from '../../../shared/sales';
import { api, errorMessage } from '../../api';
import RichTextEditor from '../ui/RichTextEditor.vue';
import RichTextView from '../ui/RichTextView.vue';

const props = defineProps<{
  field: QuoteTextField;
  label: string;
  placeholder?: string;
  context?: string;
}>();
const value = defineModel<string>({ required: true });
const max = computed(() => QUOTE_TEXT_LIMITS[props.field]);
const instructions = ref('');
const proposal = ref('');
const busy = ref(false);
const error = ref('');

async function suggest(): Promise<void> {
  const request = instructions.value.trim();
  if (!request || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const { text } = await api.post<{ text: string }>('/sales/documents/suggest', {
      field: props.field,
      instructions: request,
      current: value.value,
      context: props.context ?? '',
    });
    proposal.value = text;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}

function apply(): void {
  value.value = proposal.value;
  proposal.value = '';
}
</script>

<template>
  <div class="document-text">
    <RichTextEditor v-model="value" :label="label" :placeholder="placeholder" :maxlength="max" />
    <details class="assistant">
      <summary>{{ tr('Rédiger avec l’IA') }}</summary>
      <label class="instruction">
        <span>{{ tr('Consignes de rédaction') }}</span>
        <textarea
          v-model="instructions"
          rows="2"
          maxlength="4000"
          :placeholder="placeholder || tr('Indique les éléments à reprendre dans ce texte.')"
        ></textarea>
      </label>
      <button
        type="button"
        class="btn sm"
        :disabled="busy || !instructions.trim()"
        @click="suggest"
      >
        {{ busy ? tr('Rédaction en cours…') : tr('Proposer un texte') }}
      </button>
      <p v-if="error" class="danger-text small" role="alert">{{ error }}</p>
      <div v-if="proposal" class="proposal">
        <RichTextView :value="proposal" />
        <button type="button" class="btn primary sm" :disabled="busy" @click="apply">
          {{ value.trim() ? tr('Remplacer par la proposition') : tr('Insérer la proposition') }}
        </button>
      </div>
    </details>
  </div>
</template>

<style scoped>
.document-text {
  min-width: 0;
  display: grid;
  gap: var(--s2);
}

.assistant > summary {
  width: fit-content;
  cursor: pointer;
  color: var(--muted);
  font-size: var(--fs-14);
}

.instruction {
  display: grid;
  gap: var(--s1);
  margin: var(--s2) 0;
  font-size: var(--fs-14);
}

.proposal {
  display: grid;
  justify-items: start;
  gap: var(--s3);
  padding: var(--s4);
  margin-top: var(--s3);
  border: 1px solid var(--line);
  border-radius: var(--r);
}
</style>
