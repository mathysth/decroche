<script setup lang="ts">
/**
 * Raisons d'un refus sans appel ni réponse où les ranger, et la question « Pourquoi ? » quand un client est
 * « Pas intéressé » sans qu'on sache pourquoi.
 */
import { computed, ref } from 'vue';

import { RichTextEditor } from '../../../sdk/components';
import { dayInText, STATUS_NOTE_MAX, type ThreadEndSlotProps, tr, useLead } from '../../../sdk/ui';

import type { RefusalReason } from '../shared/refusals';
import { isAbout, useLeadRefusals } from './lead-refusals';
import RefusalReasonCard from './RefusalReasonCard.vue';

const props = defineProps<ThreadEndSlotProps>();
const ctx = useLead();
const refusals = useLeadRefusals();

const { data, busy } = refusals;
const themes = computed(() => data.value?.themes ?? []);
const loose = computed<RefusalReason[]>(() =>
  (data.value?.reasons ?? []).filter((reason) => {
    const about = (key: string) => isAbout(key)(reason);
    return !props.keys.some(about);
  }),
);
const canAdd = computed(
  () => ctx.lead.value?.role === 'pas_interesse' && !!data.value && !data.value.reasons.length,
);

const note = ref('');
async function add(): Promise<void> {
  if (note.value.trim() && (await refusals.add(note.value))) note.value = '';
}
</script>

<template>
  <section
    v-if="view === 'history' && (loose.length || canAdd)"
    class="extras"
    :aria-label="tr('Pourquoi il a dit non')"
  >
    <div v-for="reason in loose" :key="reason.id" class="one">
      <p class="small muted">
        {{ tr('Pourquoi il a dit non, noté {day}', { day: dayInText(reason.refusedAt) }) }}
      </p>
      <RefusalReasonCard
        :reason="reason"
        :themes="themes"
        :busy="busy === reason.id"
        @save="(fields) => refusals.save(reason, fields)"
        @retry="refusals.retry(reason)"
        @remove="refusals.remove(reason)"
      />
    </div>

    <form v-if="canAdd" class="ask" @submit.prevent="add">
      <RichTextEditor
        v-model="note"
        :label="tr('Pourquoi il a dit non')"
        mode="plain"
        :rows="1"
        :maxlength="STATUS_NOTE_MAX"
        :placeholder="tr('Pourquoi il a dit non ? Avec ses mots si possible.')"
      />
      <button v-if="note.trim()" type="submit" class="btn primary sm" :disabled="busy === 'add'">
        {{ tr('Noter') }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.extras,
.one,
.ask {
  display: grid;
  gap: 10px;
}

.extras {
  width: min(560px, 100%);
  margin: 14px auto;
}

.one > p {
  text-align: center;
}

.ask .btn {
  justify-self: end;
}
</style>
