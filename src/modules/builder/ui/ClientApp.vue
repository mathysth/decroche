<script setup lang="ts">
/** Le bloc d'un module sur la page d'un client */
import { computed, ref } from 'vue';

import { leadName, tr, trServer, useLead } from '../../../sdk/ui';

import { callLive, contextOf, liveApps } from './apps';
import { useLiveCode } from './code';
import ModuleFrame from './ModuleFrame.vue';

const props = defineProps<{ id: string }>();
const { lead } = useLead();
const app = computed(() => liveApps.value.find((other) => other.id === props.id));
const { code, error } = useLiveCode(app);
const problem = ref('');
const context = computed(() =>
  contextOf(props.id, {
    view: 'client',
    client: lead.value && { id: lead.value.id, name: leadName(lead.value) },
    editable: false,
  }),
);
</script>

<template>
  <h2 v-if="app">{{ trServer(app.client?.label ?? app.name) }}</h2>
  <p v-if="error || problem" class="danger-text small" role="alert">
    {{ tr('Ce module a rencontré une erreur : {reason}', { reason: error || problem }) }}
  </p>
  <ModuleFrame
    v-if="app && code && lead"
    :id="id"
    fit
    :title="trServer(app.client?.label ?? app.name)"
    :code="code"
    :context="context"
    :call="callLive(id)"
    @error="problem = $event.message"
  />
</template>
