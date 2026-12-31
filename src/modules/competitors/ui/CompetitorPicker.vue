<script setup lang="ts">
/**
 * « Déjà chez » : les concurrents d'un client ou d'un lieu trouvé, et de quoi en ajouter un. Un nouveau
 * concurrent se crée dans CompetitorDialog, sans quitter la fiche. Le slot `extra` s'affiche sous chaque pastille (prix
 * payé).
 */
import { computed, onMounted, ref } from 'vue';

import { RemovableChip, UiSelect } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';

import { competitors, loadCompetitors, type CompetitorChange } from './competitors';
import CompetitorDialog from './CompetitorDialog.vue';

const props = defineProps<{ ids: readonly number[]; disabled?: boolean }>();
const emit = defineEmits<{ change: [change: CompetitorChange] }>();

const NEW = -1;
const linked = computed(() => competitors.value.filter((c) => props.ids.includes(c.id)));
const options = computed(() => [
  ...competitors.value
    .filter((c) => !props.ids.includes(c.id))
    .map((c) => ({ value: c.id, label: c.name, count: c.clientCount })),
  { value: NEW, label: tr('Nouveau concurrent') },
]);

onMounted(() => {
  if (!competitors.value.length) void loadCompetitors().catch(() => undefined);
});

const creating = ref(false);

function choose(value: number): void {
  if (value === NEW) creating.value = true;
  else emit('change', { add: [value] });
}
function onCreated(id: number): void {
  creating.value = false;
  emit('change', { add: [id] });
}
</script>

<template>
  <div class="picker" role="group" :aria-label="tr('Déjà chez')">
    <span class="label">{{ tr('Déjà chez') }}</span>
    <div v-for="competitor in linked" :key="competitor.id" class="entry">
      <RemovableChip
        :name="competitor.name"
        :disabled="disabled"
        @remove="emit('change', { remove: [competitor.id] })"
      >
        <RouterLink
          class="ellipsis"
          :to="`/sales/competitors/${competitor.id}`"
          :title="tr('Voir sa fiche')"
          >{{ competitor.name }}</RouterLink
        >
      </RemovableChip>
      <slot name="extra" :competitor="competitor" />
    </div>
    <UiSelect
      :model-value="null"
      :options="options"
      variant="pill"
      size="sm"
      :placeholder="linked.length ? tr('Ajouter') : tr('Choisir un concurrent')"
      :aria-label="tr('Ajouter un concurrent')"
      :disabled="disabled"
      @change="choose"
    />
    <CompetitorDialog v-if="creating" @created="onCreated" @close="creating = false" />
  </div>
</template>

<style scoped>
.picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.label {
  flex: 1 0 100%;
  color: var(--muted);
  font-size: var(--fs-13);
}

.entry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  min-width: 0;
  max-width: 100%;
}

/* Avec son prix, chaque concurrent a sa ligne */
.entry:has(> :nth-child(2)) {
  flex: 1 0 100%;
}

.entry a {
  color: inherit;
}
</style>
