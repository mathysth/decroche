<script setup lang="ts">
/**
 * The conversation goes on: “find me more”, with an extra request if needed. The server only receives a number: the
 * request becomes a plan criterion, verified like the others.
 */
import { computed, ref } from 'vue';

import { formatMoney, tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import CapField from '../plan/CapField.vue';
import { MAX_CRITERIA, MAX_TARGET } from '../plan/plan';

const props = defineProps<{ search: DiscoverySearchDetail; busy: boolean; main: boolean }>();
const emit = defineEmits<{ more: [count: number, wish: string]; cap: [usd: number | null] }>();

/** The server stops at a hundred matching places per search */
const room = computed(() => Math.max(0, MAX_TARGET - props.search.counts.qualified));
const count = ref(Math.min(10, room.value));
const wish = ref('');
/** The server keeps eight criteria at most */
const full = computed(() => props.search.plan.criteria.length >= MAX_CRITERIA);
const extra = computed(() => (full.value ? '' : wish.value.trim()));
const valid = computed(() => count.value >= 1 && count.value <= room.value);

const cost = computed(() => {
  const { lowUsd, highUsd } = props.search.estimate;
  const share = count.value / props.search.targetCount;
  return { low: lowUsd * share, high: highUsd * share };
});
const left = computed(() => Math.max(0, props.search.estimate.capUsd - props.search.costUsd));
const short = computed(() => valid.value && cost.value.low > left.value);

function send(): void {
  if (valid.value) emit('more', Math.round(count.value), extra.value);
}
</script>

<template>
  <p v-if="!room" class="them">
    {{ tr('I’ve found {count} here, that’s my limit per search.', { count: MAX_TARGET }) }}
    <RouterLink class="link" to="/find?new=1">{{ tr('New search') }}</RouterLink>
  </p>
  <form v-else class="ahead" @submit.prevent="send">
    <label class="count">
      {{ tr('Find me another') }}
      <input
        v-model.number="count"
        type="number"
        min="1"
        :max="room"
        :aria-invalid="!valid"
        required
      />
    </label>
    <p v-if="!valid" class="text-2 small" role="alert">
      {{ tr('Ask me for 1 to {max} places.', { max: room }) }}
    </p>
    <p v-if="full" class="muted small">
      {{ tr('To ask for something else as well, remove a criterion from the plan first.') }}
    </p>
    <input
      v-else
      v-model="wish"
      type="text"
      maxlength="200"
      :aria-label="tr('Anything else you want')"
      :placeholder="tr('Also: with a garden, no hotels…')"
    />
    <p v-if="extra" class="muted small">
      {{ tr('I’ll add it to what matters to you and check it for every new place.') }}
    </p>
    <CapField
      v-if="short"
      :model-value="search.maxUsd"
      :usual-usd="search.estimate.capUsd"
      @update:model-value="emit('cap', $event)"
    />
    <div class="foot">
      <p v-if="valid" class="muted small">
        {{
          short
            ? tr('You have {left} left on this search, it would take at least {low}.', {
                left: formatMoney(left),
                low: formatMoney(cost.low),
              })
            : tr('Between {low} and {high}.', {
                low: formatMoney(cost.low),
                high: formatMoney(cost.high),
              })
        }}
      </p>
      <button type="submit" class="btn" :class="{ primary: main }" :disabled="!valid || busy">
        {{ tr('Keep searching') }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.ahead {
  display: grid;
  gap: var(--s3);
  width: 100%;
  padding: 16px 18px;
}

.count {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 500;
}

/* Wide enough for a three-digit number and the exclamation mark of a rejected field */
.count input {
  width: 92px;
  text-align: center;
}

.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s2) var(--s4);
}
</style>
