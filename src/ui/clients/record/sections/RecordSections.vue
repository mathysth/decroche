<script setup lang="ts">
/** Ce que son type demande en plus : ses salles, ses horaires, ce qu'il y a sur place. Ce qui est déjà noté se voit toujours. */
import { computed } from 'vue';

import { sectionsOf, type RecordSection } from '../../../../shared/trade';
import type { RecordDraft } from '../draft';
import HoursBlock from './HoursBlock.vue';
import OnSiteFold from './OnSiteFold.vue';
import RoomsBlock from './RoomsBlock.vue';

const draft = defineModel<RecordDraft>({ required: true });
defineEmits<{ show: [field: string] }>();

const asked = computed(() => sectionsOf(draft.value.activity));
const has = (section: RecordSection, noted: boolean) => asked.value.includes(section) || noted;
</script>

<template>
  <RoomsBlock
    v-if="has('rooms', draft.rooms.length > 0)"
    v-model="draft"
    @show="$emit('show', $event)"
  />
  <HoursBlock v-if="has('hours', draft.openingHours.length > 0)" v-model="draft.openingHours" />
  <OnSiteFold v-if="has('on-site', draft.amenities.length > 0)" v-model="draft" />
</template>
