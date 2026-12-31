<script setup lang="ts">
/** Pas encore de fiche : je lis son site et je la remplis, ou on la remplit à la main */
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
    ? tr('Je peux lire son site et la remplir. Tu n’auras plus qu’à relire.')
    : tr('Donne-moi son site : je le lis et je la remplis. Tu n’auras plus qu’à relire.');
});

/** Vide tant qu'on ne corrige pas l'adresse qu'on connaît : elle n'est alors pas renvoyée */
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
  // La fiche vide s'ouvre, prête à écrire
  if (await act('blank', () => api.post<LeadDetail>(path)))
    await router.replace({ query: { field: 'name' } });
}
</script>

<template>
  <EmptyState
    v-if="reading"
    role="status"
    :title="tr('Je lis son site…')"
    :text="trServer(lead.jobStep) || tr('Sa fiche s’affichera ici.')"
  />
  <EmptyState
    v-else
    :title="failed ? tr('Je n’ai pas réussi à lire son site') : tr('Pas encore de fiche')"
    :text="text"
  >
    <form @submit.prevent="read">
      <input
        v-if="failed || !lead.website"
        v-model="site"
        inputmode="url"
        autocomplete="off"
        maxlength="300"
        :aria-label="tr('Son site')"
        :placeholder="tr('www.exemple.fr')"
      />
      <button type="submit" class="btn primary" :disabled="busy !== null || !site.trim()">
        {{ failed ? tr('Réessayer') : tr('Lire son site') }}
      </button>
    </form>
    <button type="button" class="btn" :disabled="busy !== null" @click="fill">
      {{ tr('Remplir à la main') }}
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
