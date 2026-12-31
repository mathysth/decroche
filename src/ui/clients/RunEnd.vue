<script setup lang="ts">
/** Fin d'une série d'appels : ce qu'elle a donné, et ceux qu'il reste à appeler. */
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import BrandMark from '../brand/BrandMark.vue';
import { leadName, leads } from '../leads';
import { run, runCalls, stopRun, tally } from './run';

const emit = defineEmits<{ again: [leads: LeadSummary[]] }>();
const router = useRouter();

const title = computed(() => {
  const count = runCalls.value;
  if (!count || !run.value) return tr('Personne n’a été appelé.');
  const minutes = Math.max(1, Math.round((run.value.endedAt - run.value.startedAt) / 60_000));
  return tr('{count} {count:appel|appels} en {minutes} {minutes:minute|minutes}', {
    count,
    minutes,
  });
});
const found = (ids: number[]) =>
  ids.flatMap((id) => leads.value.find((lead) => lead.id === id) ?? []);
const rows = computed(() => tally.value.map((item) => ({ ...item, leads: found(item.ids) })));
/** Passés, ou jamais atteints quand on s'est arrêté avant la fin */
const left = computed(() =>
  found(
    (run.value?.steps ?? [])
      .filter((step) => !step.outcome || step.outcome === 'skipped')
      .map((step) => step.id),
  ),
);
function close(): void {
  stopRun();
  void router.push('/clients');
}
</script>

<template>
  <div class="scroll">
    <div class="flow end">
      <BrandMark :size="58" :up="false" />
      <div>
        <h1>{{ tr('Tu peux raccrocher.') }}</h1>
        <p class="muted">{{ title }}</p>
      </div>
      <dl v-if="rows.length" class="cells">
        <div v-for="row in rows" :key="row.key" class="cell">
          <dt class="label">
            {{ row.label }} <span class="num muted">{{ row.ids.length }}</span>
          </dt>
          <dd>
            <RouterLink v-for="lead in row.leads" :key="lead.id" :to="`/clients/${lead.id}`">{{
              leadName(lead)
            }}</RouterLink>
          </dd>
        </div>
      </dl>
      <div class="actions">
        <button type="button" class="btn primary" @click="close">{{ tr('Terminer') }}</button>
        <button v-if="left.length" type="button" class="btn" @click="emit('again', left)">
          {{
            left.length > 1
              ? tr('Appeler les {count} qui restent', { count: left.length })
              : tr('Appeler {name}', { name: leadName(left[0]!) })
          }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.end {
  display: grid;
  align-content: center;
  gap: var(--s6);
  max-width: 620px;
  min-height: 100%;
}

.end > svg {
  color: var(--line-strong);
}

h1 + p {
  margin-top: 6px;
  font-size: var(--fs-18);
}

.cell {
  align-items: baseline;
}

.label {
  flex: 0 0 170px;
}

dd {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 2px 14px;
  min-width: 0;
}

dd a {
  color: var(--text-2);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}

dd a:hover {
  color: var(--text);
  text-decoration-color: currentColor;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

@media (max-width: 860px) {
  .cell {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
  }

  .label {
    flex: none;
  }

  dd a {
    padding: 6px 0;
  }
}
</style>
