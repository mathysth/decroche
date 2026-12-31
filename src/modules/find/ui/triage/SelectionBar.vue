<script setup lang="ts">
/** Sous le tableau : ce qu'on fait de ceux qu'on a choisis, ou de tous ceux qui correspondent */
import { computed } from 'vue';

import { formatMoney, plural, tr } from '../../../../sdk/ui';

import type { DiscoveryItem, DiscoverySearchDetail } from '../../shared/types';
import { checkingCost } from '../words';

const props = defineProps<{
  picked: DiscoveryItem[];
  /** Rien de choisi : ceux qui correspondent, à garder d'un coup */
  matching: DiscoveryItem[];
  search: DiscoverySearchDetail;
  active: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{
  keep: [items: DiscoveryItem[]];
  reject: [items: DiscoveryItem[]];
  restore: [items: DiscoveryItem[]];
  reverify: [ids: number[]];
  clear: [];
}>();

const pending = computed(() => props.picked.filter(({ status }) => status === 'pending'));
const rejected = computed(() => props.picked.filter(({ status }) => status === 'rejected'));
</script>

<template>
  <div class="bar">
    <template v-if="picked.length">
      <p>
        {{ plural(picked.length, 'choisi') }}
        <button type="button" class="link" @click="emit('clear')">{{ tr('Tout décocher') }}</button>
      </p>
      <button
        v-if="pending.length && !active"
        type="button"
        class="btn ghost"
        :disabled="busy"
        @click="
          emit(
            'reverify',
            pending.map(({ id }) => id),
          )
        "
      >
        {{
          tr('Revérifier, environ {cost}', {
            cost: formatMoney(checkingCost(search.estimate, pending.length)),
          })
        }}
      </button>
      <button v-if="rejected.length" type="button" class="btn" @click="emit('restore', rejected)">
        {{ tr('Remettre à trier') }}
      </button>
      <button v-if="pending.length" type="button" class="btn" @click="emit('reject', pending)">
        {{ tr('Écarter') }}
      </button>
      <button type="button" class="btn primary" @click="emit('keep', picked)">
        {{ tr('Garder') }}
      </button>
    </template>
    <button v-else type="button" class="btn primary" @click="emit('keep', matching)">
      {{
        matching.length === 1
          ? tr('Garder celui qui correspond')
          : tr('Garder les {count} qui correspondent', { count: matching.length })
      }}
    </button>
  </div>
</template>

<style scoped>
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--s2);
}

p {
  flex: 1;
  white-space: nowrap;
}

.link {
  margin-left: var(--s2);
  color: var(--muted);
}
</style>
