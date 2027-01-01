<script setup lang="ts">
/** What its type also asks for: rooms, opening hours, what is on site. What is already noted is always visible. */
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
