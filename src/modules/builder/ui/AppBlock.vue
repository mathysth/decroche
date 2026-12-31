<script setup lang="ts">
/** Un module dans une page de Décroche : sur une entreprise trouvée, sur une vente */
import { computed, ref } from 'vue';

import { tr, type FrameContext } from '../../../sdk/ui';

import type { LiveApp } from '../shared/app';
import { contextOf, liveUrl } from './apps';
import { useLiveCode } from './code';
import ModuleFrame from './ModuleFrame.vue';

const props = defineProps<{ app: LiveApp; label: string; place: Partial<FrameContext> }>();
const emit = defineEmits<{ reveal: [] }>();
const { code, error } = useLiveCode(computed(() => props.app));
const problem = ref('');
const context = computed(() => contextOf(props.app.id, { editable: false, ...props.place }));
</script>

<template>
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
    :address="liveUrl(app.id)"
    @reveal="emit('reveal')"
    @error="problem = $event.message"
  />
</template>
