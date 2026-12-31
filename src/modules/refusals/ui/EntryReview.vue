<script setup lang="ts">
/** Sous un appel ou une note : sa reformulation, et pourquoi il a dit non si c'est là qu'on l'a appris */
import { computed } from 'vue';

import { type ThreadEntrySlotProps, tr } from '../../../sdk/ui';

import { isAbout, useLeadRefusals } from './lead-refusals';
import RefusalReasonCard from './RefusalReasonCard.vue';

const props = defineProps<ThreadEntrySlotProps>();
const { data, busy, save, retry, remove } = useLeadRefusals();

const review = computed(() =>
  data.value?.comments?.find(({ source, id }) => props.entry.key === `${source}-${id}`),
);
const reason = computed(() => data.value?.reasons.find(isAbout(props.entry.key)));
</script>

<template>
  <template v-if="review">
    <div v-if="review.summary" class="review">
      <p class="muted small">{{ tr('Reformulation IA') }}</p>
      <p>{{ review.summary }}</p>
    </div>
    <p v-else-if="review.processing" class="muted small">{{ tr('Reformulation en cours…') }}</p>
    <p v-else-if="review.error" class="danger-text small">{{ tr('Reformulation à relancer') }}</p>
    <p v-else-if="!review.included" class="muted small">{{ tr('Hors reformulation IA') }}</p>
    <p v-else-if="!reason" class="muted small">{{ tr('À reformuler') }}</p>
  </template>
  <RefusalReasonCard
    v-if="reason"
    :reason="reason"
    :themes="data?.themes ?? []"
    :busy="busy === reason.id"
    :note-shown-above="entry.text?.trim() === reason.originalNote.trim()"
    @save="(fields) => save(reason!, fields)"
    @retry="retry(reason!)"
    @remove="remove(reason!)"
  />
</template>

<style scoped>
.review {
  width: min(100%, 560px);
  padding: 10px 16px;
  border: 1px solid var(--line-strong);
  border-radius: var(--r-bubble);
  color: var(--text);
  text-align: left;
}
</style>
