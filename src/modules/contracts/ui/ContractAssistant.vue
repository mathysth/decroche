<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';

import { Icon, RichTextView, UiSelect } from '../../../sdk/components';
import { api, errorMessage, tr } from '../../../sdk/ui';

import { CONTRACT_TEXT_FIELDS, type ContractTextField } from '../shared/contracts';

const props = defineProps<{
  labels: Record<ContractTextField, string>;
  clauses: Record<ContractTextField, string>;
  context: string;
}>();
const emit = defineEmits<{ apply: [field: ContractTextField, text: string] }>();
const field = defineModel<ContractTextField>('field', { required: true });
interface Exchange {
  request: string;
  text: string;
}
const history = ref<Partial<Record<ContractTextField, Exchange[]>>>({});
const thread = computed(() => history.value[field.value] ?? []);
const options = CONTRACT_TEXT_FIELDS.map((value) => ({ value, label: props.labels[value] }));
const instruction = ref('');
const busy = ref(false);
const error = ref('');
const messages = ref<HTMLElement | null>(null);

async function send(): Promise<void> {
  const request = instruction.value.trim();
  if (!request || busy.value) return;
  const target = field.value;
  const earlier = history.value[target] ?? [];
  const current = earlier.at(-1)?.text ?? props.clauses[target];
  error.value = '';
  busy.value = true;
  try {
    const { text } = await api.post<{ text: string }>('/modules/contracts/suggest', {
      field: target,
      instructions: request,
      current,
      context: props.context,
    });
    history.value[target] = [...earlier, { request, text }];
    instruction.value = '';
    await nextTick();
    if (messages.value) messages.value.scrollTop = messages.value.scrollHeight;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <aside class="assistant" :aria-label="tr('Assistant de rédaction')">
    <div class="head">
      <h2>{{ tr('Assistant de rédaction') }}</h2>
      <UiSelect
        v-model="field"
        :options="options"
        :aria-label="tr('Clause à rédiger')"
        :disabled="busy"
      />
    </div>
    <div ref="messages" class="messages" aria-live="polite">
      <p v-if="!thread.length" class="muted small">
        {{ tr('Décris ce que tu veux ajouter ou demande une reformulation de la clause.') }}
      </p>
      <div v-for="(exchange, index) in thread" :key="index" class="exchange">
        <p class="request">{{ exchange.request }}</p>
        <div class="proposed">
          <RichTextView :value="exchange.text" />
          <button
            type="button"
            class="btn sm"
            :disabled="busy"
            @click="emit('apply', field, exchange.text)"
          >
            {{ tr('Appliquer à la clause') }}
          </button>
        </div>
      </div>
      <p v-if="busy" class="muted small">{{ tr('Rédaction en cours…') }}</p>
      <p v-if="error" class="danger-text small" role="alert">{{ error }}</p>
    </div>
    <div class="composer">
      <textarea
        v-model="instruction"
        :disabled="busy"
        :aria-label="tr('Consignes de rédaction')"
        :placeholder="tr('Consignes de rédaction')"
        maxlength="4000"
        rows="3"
        @keydown.ctrl.enter.prevent="send"
        @keydown.meta.enter.prevent="send"
      ></textarea>
      <button
        type="button"
        class="btn primary icon"
        :disabled="busy || !instruction.trim()"
        :aria-label="tr('Proposer un texte')"
        :title="tr('Proposer un texte')"
        @click="send"
      >
        <Icon name="arrowUp" :size="18" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
.assistant {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.head,
.messages,
.composer {
  padding: var(--s3) var(--s4);
}

.head,
.exchange {
  display: grid;
  gap: var(--s2);
}

.head {
  border-bottom: 1px solid var(--line);
}

.messages {
  display: grid;
  align-content: start;
  gap: var(--s3);
  flex: 1;
  min-height: 140px;
  max-height: 46vh;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.request,
.proposed {
  padding: var(--s2) var(--s3);
  border-radius: var(--r);
  overflow-wrap: anywhere;
}

.request {
  justify-self: end;
  background: var(--sent);
  white-space: pre-wrap;
}

.proposed {
  background: var(--sunken);
}

.proposed button {
  margin-top: var(--s2);
}

.composer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: var(--s2);
  border-top: 1px solid var(--line);
}
</style>
