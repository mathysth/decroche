<script setup lang="ts">
/** The same request made to the other AI: switch from one to the other, and what each one cost */
import { computed } from 'vue';

import { formatMoney, isAdmin, providerName, tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';

const props = defineProps<{ search: DiscoverySearchDetail }>();
const others = computed(() =>
  [props.search.replayOfSearch, ...props.search.replays].flatMap((other) => other ?? []),
);
</script>

<template>
  <div v-if="others.length" class="muted small">
    <p v-for="other in others" :key="other.id">
      {{
        other.status === 'draft'
          ? tr('La même demande attend d’être lancée avec {name}.', {
              name: providerName(other.provider),
            })
          : tr('La même demande a été faite avec {name}, pour {cost}.', {
              name: providerName(other.provider),
              cost: formatMoney(other.costUsd),
            })
      }}
      <RouterLink class="link" :to="`/find/${other.id}`">{{ tr('La voir') }}</RouterLink>
    </p>
    <p v-if="isAdmin">
      <RouterLink class="link" to="/settings/sources/comparison">{{
        tr('Comparer les deux IA')
      }}</RouterLink>
    </p>
  </div>
</template>
