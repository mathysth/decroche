<script setup lang="ts">
/** Un module sur la page d'un client : un bloc parmi les autres, ou un onglet entier */
import { computed, ref } from 'vue';

import { isAdmin, leadName, tr, trServer, useLead } from '../../../sdk/ui';

import { contextOf, liveApps, liveUrl } from './apps';
import { useLiveCode } from './code';
import ModuleFrame from './ModuleFrame.vue';

const props = defineProps<{ id: string; tab?: boolean }>();
const { lead } = useLead();
const app = computed(() => liveApps.value.find((other) => other.id === props.id));
const { code, error } = useLiveCode(app);
const problem = ref('');
const context = computed(() =>
  contextOf(props.id, {
    view: 'client',
    client: lead.value && { id: lead.value.id, name: leadName(lead.value) },
    tab: props.tab,
    editable: props.tab && isAdmin.value,
  }),
);
</script>

<template>
  <h2 v-if="app && !tab">{{ trServer(app.client?.label ?? app.name) }}</h2>
  <p v-if="error || problem" class="danger-text small" role="alert">
    {{ tr('Ce module a rencontré une erreur : {reason}', { reason: error || problem }) }}
  </p>
  <ModuleFrame
    v-if="app && code && lead"
    :id="id"
    :fit="!tab"
    :title="trServer(app.client?.label ?? app.name)"
    :code="code"
    :context="context"
    :address="liveUrl(id)"
    @error="problem = $event.message"
  />
</template>
