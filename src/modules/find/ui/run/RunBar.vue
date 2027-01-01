<script setup lang="ts">
/**
 * The banner of a running search, above the table as well as above a place to sort: what it is doing, where it is, what
 * it costs, and a way to stop it. When it has finished, it says so and stays until closed.
 */
import { computed, ref, watch } from 'vue';

import { Icon, LevelMeter, Spinner } from '../../../../sdk/components';
import { formatMoney, tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import { foundText, isHalted, outcomeText, progressShare, progressText } from '../words';
import RunDetails from './RunDetails.vue';

const props = defineProps<{ search: DiscoverySearchDetail; active: boolean; busy: boolean }>();
const emit = defineEmits<{ stop: []; reload: []; close: [] }>();

const open = ref(false);
/** The server only says it for a moment, then talks again about the places it is finishing reading */
const stopping = ref(false);
watch(
  [() => props.search.progress, () => props.active],
  ([progress, active]) => {
    if (!active) stopping.value = false;
    else if (progress?.startsWith('Arrêt demandé')) stopping.value = true;
  },
  { immediate: true },
);

const halted = computed(() => isHalted(props.search.status));
const outcome = computed(() =>
  [outcomeText(props.search), props.search.counts.total ? foundText(props.search.items) : null]
    .filter(Boolean)
    .join(' '),
);
</script>

<template>
  <section class="run-bar" :aria-label="tr('Où en est la recherche')">
    <div class="line">
      <Spinner v-if="active" class="sign" :size="20" />
      <Icon v-else class="sign" :name="halted ? 'alert' : 'check'" :size="20" />
      <div class="say">
        <p class="doing" role="status">
          <template v-if="active">{{ progressText(search, stopping) }}</template>
          <template v-else>{{
            halted ? tr('La recherche s’est arrêtée.') : tr('C’est fini.')
          }}</template>
        </p>
        <p v-if="!active" class="text-2 small">{{ outcome }}</p>
        <p v-else-if="search.status === 'running' || search.counts.total" class="text-2 small">
          {{
            tr('{found} {found:trouvé|trouvés} sur {target} demandés, {cost} dépensés.', {
              found: search.counts.qualified,
              target: search.targetCount,
              cost: formatMoney(search.costUsd),
            })
          }}
        </p>
      </div>
      <div class="actions">
        <button type="button" class="link small" :aria-expanded="open" @click="open = !open">
          {{ open ? tr('Cacher le déroulé') : tr('Voir le déroulé') }}
        </button>
        <button
          v-if="active"
          type="button"
          class="btn sm"
          :disabled="busy || stopping"
          @click="emit('stop')"
        >
          {{ stopping ? tr('Je m’arrête…') : tr('Arrêter') }}
        </button>
        <button v-else type="button" class="btn sm" @click="emit('close')">
          {{ tr('Fermer') }}
        </button>
      </div>
    </div>
    <div v-if="active" class="track">
      <LevelMeter class="meter" :value="progressShare(search)" :label="tr('Avancement')" />
      <span class="glint" aria-hidden="true"></span>
    </div>
    <div v-if="open" class="details">
      <RunDetails :search="search" :active="active" @reload="emit('reload')" />
    </div>
  </section>
</template>

<style scoped>
.run-bar {
  display: grid;
  flex: none;
  gap: 10px;
  padding: 12px 20px 14px 28px;
  border-bottom: 1px solid var(--line);
  background: var(--sunken);
}

.line {
  display: flex;
  align-items: center;
  gap: 8px var(--s3);
}

.say {
  flex: 1;
  min-width: 0;
}

.doing {
  font-weight: 550;
}

.actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--s4);
}

.actions .btn {
  background: var(--surface);
}

.actions .btn:hover:not(:disabled) {
  background: var(--line-strong);
}

.track {
  position: relative;
  overflow: hidden;
  border-radius: 3px;
}

.track .meter {
  width: 100%;
}

/* A glint passes over the bar: it's working, even when the number doesn't move */
.glint {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, transparent, var(--surface), transparent) no-repeat;
  background-size: 30% 100%;
  opacity: 0.75;
  transform: translateX(-100%);
  animation: glint 1.8s linear infinite;
}

@keyframes glint {
  from {
    transform: translateX(-30%);
  }

  to {
    transform: translateX(100%);
  }
}

.details {
  max-height: 38vh;
  overflow: auto;
}

@media (max-width: 860px) {
  .run-bar {
    padding-right: 16px;
    padding-left: 16px;
  }

  .line {
    flex-wrap: wrap;
  }

  .say {
    flex-basis: calc(100% - 20px - var(--s3));
    flex-grow: 0;
  }

  .actions {
    flex: 1;
    justify-content: space-between;
  }
}
</style>
