<script setup lang="ts">
/** Dans la fiche : ses salles, ses horaires, et ce qu'il y a sur place pour un lieu */
import type { RecordDraft } from '../../../../sdk/ui';
import HoursBlock from './HoursBlock.vue';
import OnSiteFold from './OnSiteFold.vue';
import RoomsBlock from './RoomsBlock.vue';

const draft = defineModel<RecordDraft>({ required: true });
defineEmits<{ show: [field: string] }>();
</script>

<template>
  <RoomsBlock v-model="draft" @show="$emit('show', $event)" />
  <HoursBlock v-model="draft.openingHours" />
  <OnSiteFold v-if="draft.activity === 'venue'" v-model="draft" />
</template>
