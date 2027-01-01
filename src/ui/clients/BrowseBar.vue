<script setup lang="ts">
/** At the top of a client: where they are in the list, and a way to move to the others without going back to it. */
import { computed, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import Icon from '../components/Icon.vue';
import { leadName } from '../leads';
import type { Place } from './browse';

const props = defineProps<{ place: Place }>();
const emit = defineEmits<{ go: [id: number] }>();

/** While sliding, you read the name before opening */
const aimed = ref<number | null>(null);
const slider = ref<HTMLInputElement | null>(null);
const shown = computed(() => aimed.value ?? props.place.at);
const target = computed(() => props.place.leads[shown.value]);
const previous = computed(() => props.place.leads[props.place.at - 1]);
const next = computed(() => props.place.leads[props.place.at + 1]);
const share = computed(() => (shown.value / (props.place.leads.length - 1)) * 100);
watch(
  () => props.place.leads[props.place.at]?.id,
  () => (aimed.value = null),
);

function aim(event: Event): void {
  aimed.value = Number((event.target as HTMLInputElement).value);
}
function land(): void {
  const lead = target.value;
  aimed.value = null;
  // Leaving the record may have been refused: the cursor goes back to its place
  if (slider.value) slider.value.value = String(props.place.at);
  if (lead && lead.id !== props.place.leads[props.place.at]?.id) emit('go', lead.id);
}
</script>

<template>
  <nav class="browse" :aria-label="tr('Passer d’un client à l’autre')">
    <button
      type="button"
      class="btn ghost icon sm"
      :disabled="!previous"
      :aria-label="tr('Client précédent')"
      :title="previous ? tr('Précédent : {name} (K)', { name: leadName(previous) }) : undefined"
      @click="previous && emit('go', previous.id)"
    >
      <Icon name="chevronLeft" :size="19" />
    </button>
    <div class="track" :style="{ '--fill': `${share}%` }">
      <input
        ref="slider"
        type="range"
        min="0"
        :max="place.leads.length - 1"
        :value="shown"
        :aria-label="tr('Place dans la liste')"
        :aria-valuetext="target && `${shown + 1}, ${leadName(target)}`"
        @input="aim"
        @change="land"
        @pointerup="slider?.blur()"
      />
      <span v-if="aimed !== null && target" class="aimed ellipsis" aria-hidden="true">{{
        leadName(target)
      }}</span>
    </div>
    <p class="where" :title="place.title">
      <span class="num">{{
        tr('{at} sur {total}', { at: shown + 1, total: place.leads.length })
      }}</span>
    </p>
    <button
      type="button"
      class="btn sm next"
      :disabled="!next"
      :title="next ? tr('Suivant : {name} (J)', { name: leadName(next) }) : undefined"
      @click="next && emit('go', next.id)"
    >
      {{ tr('Suivant') }}<Icon name="chevronRight" :size="17" />
    </button>
  </nav>
</template>

<style scoped>
.browse {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  padding: 7px 14px 7px 10px;
  border-bottom: 1px solid var(--line);
}

.browse > .btn {
  flex: none;
}

.track {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
}

/* Under the cursor, on top of the page: the track does not move under the mouse */
.aimed {
  position: absolute;
  z-index: 6;
  top: 100%;
  left: clamp(120px, var(--fill), calc(100% - 120px));
  max-width: 240px;
  padding: 5px 12px;
  border-radius: 14px;
  background: var(--primary);
  color: var(--on-primary);
  font-size: var(--fs-14);
  font-weight: 550;
  translate: -50% 0;
  pointer-events: none;
}

.where {
  flex: none;
  color: var(--text-2);
  font-size: var(--fs-14);
  white-space: nowrap;
}

.next {
  gap: 4px;
}

@media (max-width: 860px) {
  .browse {
    gap: 6px;
    padding: 4px 8px 4px 4px;
  }

  input {
    height: 44px;
  }
}
</style>
