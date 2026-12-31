<script setup lang="ts">
/** Sa réponse à la demande : le plan à corriger avant de lancer, une phrase ensuite (le plan entier reste à un clic) */
import { computed, ref } from 'vue';

import { tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import { howMany } from '../words';
import PlanEditor from './PlanEditor.vue';

const props = defineProps<{
  search: DiscoverySearchDetail;
  active: boolean;
  expanded?: boolean;
  busy: boolean;
  update: (search: DiscoverySearchDetail) => void;
}>();
const emit = defineEmits<{ launch: [] }>();

const open = ref(false);
/** « Je cherche 25 lieux dans cette zone : Lyon et alentours. » */
const said = computed(() => {
  const { targetCount, plan } = props.search;
  const count = howMany(targetCount, plan.entityType);
  const place = plan.geography.trim();
  if (!place)
    return props.active
      ? tr('Je cherche {count}, sans limite de zone.', { count })
      : tr('J’ai cherché {count}, sans limite de zone.', { count });
  return props.active
    ? tr('Je cherche {count} dans cette zone : {place}.', { count, place })
    : tr('J’ai cherché {count} dans cette zone : {place}.', { count, place });
});

const editor = ref<InstanceType<typeof PlanEditor> | null>(null);
/** Enregistre ce qui vient d'être tapé dans le plan, s'il est ouvert */
const save = () => editor.value?.save();
defineExpose({ save });
</script>

<template>
  <p v-if="search.status !== 'draft' && !expanded" class="them">
    {{ said }}
    <button type="button" class="link" :aria-expanded="open" @click="open = !open">
      {{ open ? tr('Cacher le plan') : tr('Voir le plan') }}
    </button>
  </p>
  <PlanEditor
    v-if="expanded || open || search.status === 'draft'"
    ref="editor"
    :search="search"
    :active="active"
    :busy="busy"
    :update="update"
    @launch="emit('launch')"
  />
</template>
