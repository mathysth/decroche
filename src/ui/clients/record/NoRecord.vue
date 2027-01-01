<script setup lang="ts">
/** No record yet: I read their site and fill it in, or it is filled in by hand */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { tr, trServer } from '../../../shared/i18n';
import type { LeadDetail } from '../../../shared/types';
import { api } from '../../api';
import EmptyState from '../../components/EmptyState.vue';
import { useLead } from '../../components/panel/context';

const router = useRouter();
const { act, busy, ...ctx } = useLead();
const lead = computed(() => ctx.lead.value as LeadDetail);
const reading = computed(
  () => lead.value.jobState === 'queued' || lead.value.jobState === 'running',
);
const failed = computed(() => lead.value.jobState === 'error');
const text = computed(() => {
  if (failed.value) return trServer(lead.value.jobError) ?? '';
  return lead.value.website
    ? tr('I can read their website and fill it in. All you’ll have to do is check it.')
    : tr(
        'Give me their website: I’ll read it and fill this in. All you’ll have to do is check it.',
      );
});

/** Empty as long as the known address isn't corrected: it is then not sent back */
const typed = ref<string | null>(null);
const site = computed({
  get: () => typed.value ?? lead.value.website ?? '',
  set: (text) => (typed.value = text),
});
async function read(): Promise<void> {
  const path = `/leads/${lead.value.id}`;
  const website = site.value.trim();
  if (
    typed.value === null ||
    (await act('website', () => api.patch<LeadDetail>(path, { website })))
  )
    await act('collect', () => api.post<LeadDetail>(`${path}/collect`, { mode: 'collect' }));
}
async function fill(): Promise<void> {
  const path = `/leads/${lead.value.id}/record/blank`;
  // The empty record opens, ready to write
  if (await act('blank', () => api.post<LeadDetail>(path)))
    await router.replace({ query: { field: 'name' } });
}
</script>

<template>
  <EmptyState
    v-if="reading"
    role="status"
    :title="tr('Reading their website…')"
    :text="trServer(lead.jobStep) || tr('Their profile will show up here.')"
  />
  <EmptyState
    v-else
    :title="failed ? tr('I couldn’t read their website') : tr('No profile yet')"
    :text="text"
  >
    <form @submit.prevent="read">
      <input
        v-if="failed || !lead.website"
        v-model="site"
        inputmode="url"
        autocomplete="off"
        maxlength="300"
        :aria-label="tr('Their website')"
        :placeholder="tr('www.example.com')"
      />
      <button type="submit" class="btn primary" :disabled="busy !== null || !site.trim()">
        {{ failed ? tr('Try again') : tr('Read their website') }}
      </button>
    </form>
    <button type="button" class="btn" :disabled="busy !== null" @click="fill">
      {{ tr('Fill in by hand') }}
    </button>
  </EmptyState>
</template>

<style scoped>
form {
  display: flex;
  gap: var(--s2);
  min-width: 0;
  max-width: 100%;
}

input {
  width: 240px;
}

.btn {
  flex: none;
}
</style>
