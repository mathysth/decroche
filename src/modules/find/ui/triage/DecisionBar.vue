<script setup lang="ts">
/**
 * The two actions, always in the same place: reject or keep. A place already decided can be put back up for sorting.
 */
import { Icon } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';
import type { DiscoveryItem } from '../../shared/types';
import type { Side } from './swipe';

defineProps<{
  item: DiscoveryItem;
  /** “3 of 12” */
  place: string;
  first: boolean;
  last: boolean;
  /** On touch, the button the pushed card is about to hit */
  aim: Side | null;
}>();
const emit = defineEmits<{ keep: []; reject: []; restore: []; previous: []; next: [] }>();
</script>

<template>
  <div class="bar">
    <div class="place">
      <button
        type="button"
        class="btn ghost icon"
        :disabled="first"
        :aria-label="tr('Lieu précédent')"
        :title="tr('Lieu précédent (P)')"
        aria-keyshortcuts="P"
        @click="emit('previous')"
      >
        <Icon name="chevronLeft" :size="20" />
      </button>
      <span aria-live="polite">{{ place }}</span>
      <button
        type="button"
        class="btn ghost icon"
        :disabled="last"
        :aria-label="tr('Lieu suivant')"
        :title="tr('Lieu suivant (N)')"
        aria-keyshortcuts="N"
        @click="emit('next')"
      >
        <Icon name="chevronRight" :size="20" />
      </button>
    </div>

    <div class="gestures">
      <RouterLink v-if="item.leadId" class="btn lg" :to="`/clients/${item.leadId}`">{{
        tr('Voir ce client')
      }}</RouterLink>
      <button
        v-if="item.status === 'pending'"
        type="button"
        class="btn lg"
        :class="{ aimed: aim === 'left' }"
        @click="emit('reject')"
      >
        {{ tr('Écarter') }}<kbd aria-hidden="true">E</kbd>
      </button>
      <button
        v-if="item.status === 'rejected'"
        type="button"
        class="btn lg"
        @click="emit('restore')"
      >
        {{ tr('Remettre à trier') }}
      </button>
      <button
        v-if="item.status === 'pending' || item.status === 'rejected'"
        type="button"
        class="btn primary lg"
        :class="{ aimed: aim === 'right' }"
        @click="emit('keep')"
      >
        {{ tr('Garder') }}<kbd aria-hidden="true">G</kbd>
      </button>
    </div>
  </div>
</template>

<style scoped>
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s2) var(--s3);
}

.place {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: -10px;
  color: var(--muted);
}

.gestures {
  display: flex;
  gap: var(--s2);
}

kbd {
  font: inherit;
  font-size: var(--fs-14);
  font-weight: 400;
  opacity: 0.6;
}

.aimed {
  transform: scale(1.05);
}

.aimed:not(.primary) {
  background: var(--btn-hover);
}

@media (hover: none) {
  kbd {
    display: none;
  }
}

/* For the thumb: two large buttons, the position in the queue above */
@media (max-width: 860px) {
  .bar {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }

  .place {
    justify-content: center;
    margin: 0;
  }

  .gestures > * {
    flex: 1;
  }
}
</style>
