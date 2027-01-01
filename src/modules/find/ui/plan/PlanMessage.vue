<script setup lang="ts">
/**
 * Its answer to the request: the plan to correct before launching, one sentence afterwards (the full plan stays one
 * click away)
 */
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
/** “I'm looking for 25 places in this area: Lyon and surroundings.” */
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
/** Saves what has just been typed in the plan, if it is open */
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
