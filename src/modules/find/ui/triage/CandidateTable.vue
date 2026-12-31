<script setup lang="ts">
/** Tous les candidats côte à côte : comparer, en choisir plusieurs, voir la preuve d'un critère sous sa case */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { tr, trServer, usePopover } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';
import type { CriterionRow } from './candidate';
import CandidateRow from './CandidateRow.vue';
import Evidence from './Evidence.vue';
import PickAll from './PickAll.vue';
import SortHead from './SortHead.vue';
import { isDecidable, type Table } from './table';
import TableTools from './TableTools.vue';
import { shortCriterion } from './verdict';

const props = defineProps<{ search: DiscoverySearchDetail; table: Table; active: boolean }>();
const { filter, words, sort, rows, picked, view } = props.table;

function pick(id: number): void {
  const next = new Set(picked.value);
  if (!next.delete(id)) next.add(id);
  picked.value = next;
}

const scroller = ref<HTMLElement | null>(null);
onMounted(() => scroller.value?.scrollTo(view));
onBeforeUnmount(() => {
  const { scrollTop: top = 0, scrollLeft: left = 0 } = scroller.value ?? {};
  Object.assign(view, { top, left });
});
watch([filter, words, sort], () => scroller.value?.scrollTo({ top: 0 }), { flush: 'post' });

const cell = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const proof = ref<CriterionRow[]>([]);
// Calé à droite de sa case : le panneau est plus large qu'une colonne, il sortirait de l'écran
const { open, style, show, hide } = usePopover(cell, panel, {
  align: 'end',
  matchWidth: false,
  maxHeight: 420,
});
async function prove(asked: HTMLElement, answers: CriterionRow[]): Promise<void> {
  const again = open.value && cell.value === asked;
  hide(again);
  if (again) return;
  cell.value = asked;
  proof.value = answers;
  await show();
  panel.value?.focus();
}
</script>

<template>
  <TableTools :table="table" />
  <p v-if="!rows.length" class="muted none">
    {{ words.trim() ? tr('Aucun lieu avec ces mots.') : tr('Aucun lieu ici pour l’instant.') }}
  </p>
  <div v-else ref="scroller" class="scroll tbl-wrap">
    <table class="tbl sticky-first stack-sm">
      <thead>
        <tr>
          <SortHead v-model="sort" by="name" :label="tr('Nom')"
            ><PickAll :table="table"
          /></SortHead>
          <SortHead v-model="sort" by="promise" :label="tr('Où il en est')" />
          <SortHead v-model="sort" by="score" :label="tr('Note sur 100')" />
          <th v-for="criterion in search.plan.criteria" :key="criterion" :title="criterion">
            <span class="criterion">{{ shortCriterion(criterion) }}</span>
          </th>
          <th :title="search.mandatoryCriteria.map(shortCriterion).join(', ')">
            {{ tr('L’essentiel') }}
          </th>
          <th v-for="column in search.plan.enrichments" :key="column.key">
            {{ trServer(column.label) }}
          </th>
          <th>{{ tr('Le joindre') }}</th>
        </tr>
      </thead>
      <tbody>
        <CandidateRow
          v-for="item in rows"
          :key="item.id"
          :item="item"
          :plan="search.plan"
          :active="active"
          :picked="isDecidable(item) && picked.has(item.id)"
          @pick="pick(item.id)"
          @prove="prove"
        />
      </tbody>
    </table>
  </div>

  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      class="ui-pop proof"
      role="dialog"
      :aria-label="tr('Ce que j’ai trouvé')"
      tabindex="-1"
      :style="style"
      @keydown.esc.stop="hide()"
    >
      <Evidence v-for="row in proof" :key="row.label" :row="row" />
    </div>
  </Teleport>
</template>

<style scoped>
.none {
  padding: var(--s6) 28px;
}

.tbl-wrap {
  padding: 0 16px;
}

.criterion {
  display: -webkit-box;
  overflow: hidden;
  width: max-content;
  max-width: 130px;
  line-height: 1.25;
  white-space: normal;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.proof {
  gap: var(--s3);
  width: 380px;
  padding: 16px;
  overflow-y: auto;
}

@media (max-width: 860px) {
  .none {
    padding: var(--s6) 16px;
  }

  .proof {
    width: auto;
  }
}
</style>
