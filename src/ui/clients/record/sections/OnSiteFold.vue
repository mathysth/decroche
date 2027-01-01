<script setup lang="ts">
/** What a venue has: collapsed, what is checked reads at a glance */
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
  <Fold :title="tr('On site')" :hint="checked || tr('Nothing noted')">
    <div class="on-site" data-field="amenities">
      <p class="muted">
        {{ tr('Tick what their website mentions. It applies to all their rooms.') }}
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
