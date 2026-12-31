<script setup>
/**
 * « Déjà chez » : les concurrents d'un client ou d'une entreprise trouvée, et de quoi en ajouter un, même nouveau. Le slot
 * `extra` se met à côté de chaque nom.
 */
import { computed, ref } from 'vue';
import { t } from 'decroche';

import CompetitorDialog from './CompetitorDialog.vue';

const props = defineProps({ competitors: Array, links: Array, disabled: Boolean });
const emit = defineEmits(['add', 'remove']);

const NEW = 0;
const linked = computed(() =>
  props.links.flatMap((link) => {
    const competitor = props.competitors.find(({ id }) => id === link.competitorId);
    return competitor ? [{ link, competitor }] : [];
  }),
);
const options = computed(() => [
  ...props.competitors
    .filter(({ id }) => !props.links.some(({ competitorId }) => competitorId === id))
    .map(({ id, name }) => ({ value: id, label: name })),
  { value: NEW, label: t('Nouveau concurrent') },
]);

const creating = ref(false);
function choose(id) {
  if (id === NEW) creating.value = true;
  else emit('add', id);
}
function created({ id }) {
  creating.value = false;
  emit('add', id);
}
</script>

<template>
  <div class="picker" role="group" :aria-label="t('Déjà chez')">
    <div v-for="{ link, competitor } in linked" :key="competitor.id" class="entry">
      <Chip :name="competitor.name" :disabled="disabled" @remove="emit('remove', link)">
        <Link :to="`sheet/${competitor.id}`" class="ellipsis" :title="t('Voir sa fiche')">{{
          competitor.name
        }}</Link>
      </Chip>
      <slot name="extra" :competitor="competitor" />
    </div>
    <Select
      :model-value="null"
      :options="options"
      :placeholder="linked.length ? t('Ajouter') : t('Choisir un concurrent')"
      :aria-label="t('Ajouter un concurrent')"
      :disabled="disabled"
      size="sm"
      @update:model-value="choose"
    />
    <CompetitorDialog v-if="creating" @saved="created" @close="creating = false" />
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
