<script setup lang="ts">
/** A proposed action: what will change, for whom, and the button that does it. Nothing happens before that click. */
import { computed, ref } from 'vue';

import { Icon, Spinner } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';

import type { ProposedAction } from '../shared/assistant';
import { clientName, describe, prepareNames } from './actions';

const props = defineProps<{ proposed: ProposedAction; working: boolean; disabled: boolean }>();
const emit = defineEmits<{ run: []; dismiss: [] }>();

prepareNames(props.proposed.action);
const card = computed(() => describe(props.proposed.action));
/** Beyond that, the list would hide the button */
const SHORT = 6;
const all = ref(false);
const lines = computed(() => (all.value ? card.value.lines : card.value.lines.slice(0, SHORT)));
const clients = computed(() =>
  all.value ? card.value.clients : card.value.clients.slice(0, SHORT),
);
const hidden = computed(
  () =>
    card.value.lines.length + card.value.clients.length - lines.value.length - clients.value.length,
);
const open = computed(
  () => props.proposed.state === 'proposed' || props.proposed.state === 'failed',
);
</script>

<template>
  <article class="action" :class="proposed.state">
    <h3>{{ card.title }}</h3>
    <ul v-if="lines.length" class="list-plain lines">
      <li v-for="(line, index) in lines" :key="index">{{ line }}</li>
    </ul>
    <ul v-if="clients.length" class="list-plain clients">
      <li v-for="client in clients" :key="client.id">
        <RouterLink :to="`/clients/${client.id}`" class="link">{{
          clientName(client.id)
        }}</RouterLink>
        <span v-if="client.reason" class="muted small reason">{{ client.reason }}</span>
      </li>
    </ul>
    <button v-if="hidden || all" type="button" class="link small" @click="all = !all">
      {{ all ? tr('Réduire') : tr('Voir les {count} autres', { count: hidden }) }}
    </button>

    <p v-if="proposed.state === 'failed'" class="refused small" role="alert">
      {{ proposed.outcome }}
    </p>
    <div v-if="open" class="row">
      <button
        type="button"
        class="btn sm"
        :class="card.danger ? 'danger-solid' : 'primary'"
        :disabled="disabled || working"
        @click="emit('run')"
      >
        <Spinner v-if="working" :size="15" />{{
          proposed.state === 'failed' ? tr('Réessayer') : card.verb
        }}
      </button>
      <button type="button" class="btn ghost sm" :disabled="working" @click="emit('dismiss')">
        {{ tr('Laisser') }}
      </button>
    </div>
    <p v-else class="result small" role="status">
      <Icon v-if="proposed.state === 'done'" name="check" :size="16" />
      <span>{{ proposed.state === 'done' ? proposed.outcome : tr('Laissé de côté') }}</span>
      <RouterLink v-if="proposed.to" :to="proposed.to" class="link">{{ tr('Ouvrir') }}</RouterLink>
    </p>
  </article>
</template>

<style scoped>
.action {
  display: grid;
  gap: var(--s2);
  justify-items: start;
  padding: var(--s4) var(--s5);
  border-radius: var(--r-lg);
  box-shadow: inset 0 0 0 1.5px var(--line-strong);
}

.action.done,
.action.dismissed {
  background: var(--sunken);
  box-shadow: none;
}

.action.dismissed {
  color: var(--muted);
}

h3 {
  font-size: var(--fs-15);
  font-weight: 650;
}

.lines,
.clients {
  display: grid;
  gap: 3px;
  width: 100%;
  overflow-wrap: anywhere;
}

.lines {
  color: var(--text-2);
  white-space: pre-line;
}

.reason {
  margin-left: 8px;
}

.row {
  margin-top: 4px;
}

.refused {
  color: var(--danger);
}

.result {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  color: var(--text-2);
}
</style>
