<script setup lang="ts">
/**
 * La conversation continue : « trouve-m'en d'autres », avec une demande en plus si besoin. Le serveur ne reçoit qu'un
 * nombre : la demande devient un critère du plan, vérifié comme les autres.
 */
import { computed, ref } from 'vue';

import { formatMoney, tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import CapField from '../plan/CapField.vue';
import { MAX_CRITERIA, MAX_TARGET } from '../plan/plan';

const props = defineProps<{ search: DiscoverySearchDetail; busy: boolean; main: boolean }>();
const emit = defineEmits<{ more: [count: number, wish: string]; cap: [usd: number | null] }>();

/** Le serveur s'arrête à cent lieux qui correspondent par recherche */
const room = computed(() => Math.max(0, MAX_TARGET - props.search.counts.qualified));
const count = ref(Math.min(10, room.value));
const wish = ref('');
/** Le serveur garde huit critères au plus */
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
    {{ tr('J’en ai trouvé {count} ici, c’est mon maximum par recherche.', { count: MAX_TARGET }) }}
    <RouterLink class="link" to="/find?new=1">{{ tr('Nouvelle recherche') }}</RouterLink>
  </p>
  <form v-else class="ahead" @submit.prevent="send">
    <label class="count">
      {{ tr('Trouve-m’en encore') }}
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
      {{ tr('Demande-moi de 1 à {max} lieux.', { max: room }) }}
    </p>
    <p v-if="full" class="muted small">
      {{ tr('Pour demander autre chose en plus, enlève d’abord un critère du plan.') }}
    </p>
    <input
      v-else
      v-model="wish"
      type="text"
      maxlength="200"
      :aria-label="tr('Ce que tu veux en plus')"
      :placeholder="tr('En plus : avec un parc, pas d’hôtels…')"
    />
    <p v-if="extra" class="muted small">
      {{ tr('Je l’ajoute à ce qui compte pour toi, et je le vérifie sur chaque nouveau lieu.') }}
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
            ? tr('Il te reste {left} sur cette recherche, il en faudrait au moins {low}.', {
                left: formatMoney(left),
                low: formatMoney(cost.low),
              })
            : tr('Entre {low} et {high}.', {
                low: formatMoney(cost.low),
                high: formatMoney(cost.high),
              })
        }}
      </p>
      <button type="submit" class="btn" :class="{ primary: main }" :disabled="!valid || busy">
        {{ tr('Chercher encore') }}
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

/* Assez large pour un nombre à trois chiffres et le point d'exclamation d'un champ refusé */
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
