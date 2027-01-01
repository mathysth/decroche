<script setup lang="ts">
/** When it has finished, or if it stopped early: what it brings back, why, and a way to resume */
import { computed, ref } from 'vue';

import { formatMoney, isAdmin, tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import CapField from '../plan/CapField.vue';
import { foundText, hitItsCap, isHalted, isSpent, outcomeText } from '../words';
import RunDetails from './RunDetails.vue';

const props = defineProps<{
  search: DiscoverySearchDetail;
  busy: boolean;
  /** Nothing else to do here: resume becomes the main button */
  main: boolean;
}>();
const emit = defineEmits<{ resume: []; cap: [usd: number | null]; reload: [] }>();

const open = ref(false);
const halted = computed(() => isHalted(props.search.status));
/** Nothing starts again until its maximum spend has been raised */
const spent = computed(() => isSpent(props.search));
const monthSpent = computed(
  () => props.search.status === 'stopped_budget' && !hitItsCap(props.search),
);
/** Stopped without bringing anything back: saying why is enough */
const found = computed(() =>
  halted.value && !props.search.counts.total ? null : foundText(props.search.items),
);
</script>

<template>
  <div class="them">
    <p v-if="outcomeText(search)">
      {{ outcomeText(search) }}
      <RouterLink v-if="monthSpent && isAdmin" class="link" to="/settings/models">{{
        tr('Changer le budget')
      }}</RouterLink>
    </p>
    <p v-if="found">{{ found }}</p>
    <button type="button" class="link small" :aria-expanded="open" @click="open = !open">
      {{ open ? tr('Cacher le déroulé') : tr('Voir le déroulé') }}
    </button>
  </div>
  <RunDetails v-if="open" :search="search" :active="false" @reload="emit('reload')" />
  <div v-if="halted" class="resume">
    <CapField
      v-if="spent || hitItsCap(search)"
      :model-value="search.maxUsd"
      :usual-usd="search.estimate.capUsd"
      :hint="
        spent
          ? tr('J’ai déjà dépensé {cost} : mets plus pour que je continue.', {
              cost: formatMoney(search.costUsd),
            })
          : undefined
      "
      @update:model-value="emit('cap', $event)"
    />
    <button
      type="button"
      class="btn"
      :class="{ primary: main }"
      :disabled="busy || spent"
      @click="emit('resume')"
    >
      {{ tr('Reprendre la recherche') }}
    </button>
  </div>
</template>

<style scoped>
.resume {
  display: grid;
  gap: var(--s3);
  justify-items: start;
  max-width: 320px;
}
</style>
