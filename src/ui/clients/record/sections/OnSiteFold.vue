<script setup lang="ts">
/** Ce qu'il y a chez un lieu : replié, ce qui est coché se lit d'un coup d'œil */
import { computed } from 'vue';

import { formatter } from '../../../../shared/base';
import { currentLocale, tr } from '../../../../shared/i18n';
import { moduleHint } from '../../../modules/registry';
import { type RecordDraft } from '../draft';
import Fold from '../../../components/Fold.vue';
import { isSmoking, amenityGroups, smokingLabel } from '../../../../shared/amenities';
import AmenitiesPicker from './AmenitiesPicker.vue';

const draft = defineModel<RecordDraft>({ required: true });

const checked = computed(() => {
  const { amenities, smoking } = draft.value;
  const labels = amenityGroups()
    .flatMap(({ items }) => items)
    .filter(({ id }) => amenities.includes(id))
    .map(({ label }) => label);
  return formatter(currentLocale()).list([
    ...labels,
    ...(isSmoking(smoking) ? [smokingLabel(smoking)] : []),
  ]);
});
</script>

<template>
  <Fold :title="tr('Sur place')" :hint="checked || tr('Rien de noté')">
    <div class="on-site" data-field="amenities">
      <p class="muted">
        {{ tr('Coche ce que son site annonce. Ça vaut pour toutes ses salles.') }}
        {{ moduleHint('amenities') }}
      </p>
      <AmenitiesPicker v-model:amenities="draft.amenities" v-model:smoking="draft.smoking" />
    </div>
  </Fold>
</template>

<style scoped>
.on-site {
  display: grid;
  gap: var(--s4);
}
</style>
