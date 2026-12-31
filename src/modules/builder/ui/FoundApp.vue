<script setup lang="ts">
import { computed, ref } from 'vue';

import { tr, trServer, type FrameContext } from '../../../sdk/ui';

import type { LiveApp } from '../shared/app';
import { callLive, contextOf } from './apps';
import { useLiveCode } from './code';
import ModuleFrame from './ModuleFrame.vue';

const props = defineProps<{ app: LiveApp; found: NonNullable<FrameContext['found']> }>();
const emit = defineEmits<{ reveal: [] }>();
const label = computed(() => trServer(props.app.found?.label ?? props.app.name));
const { code, error } = useLiveCode(computed(() => props.app));
const problem = ref('');
const context = computed(() =>
  contextOf(props.app.id, { view: 'found', found: props.found, editable: false }),
);
</script>

<template>
  <section>
    <h4>{{ label }}</h4>
    <p v-if="error || problem" class="danger-text small" role="alert">
      {{ tr('Ce module a rencontré une erreur : {reason}', { reason: error || problem }) }}
    </p>
    <ModuleFrame
      v-if="code"
      :id="app.id"
      fit
      :title="label"
      :code="code"
      :context="context"
      :call="callLive(app.id)"
      @reveal="emit('reveal')"
      @error="problem = $event.message"
    />
  </section>
</template>

<style scoped>
h4 {
  margin: 0 0 4px;
  color: var(--muted);
  font-size: var(--fs-13);
  font-weight: 400;
}
</style>
