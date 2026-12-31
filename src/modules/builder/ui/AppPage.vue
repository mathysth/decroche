<script setup lang="ts">
/** Une page d'un module écrit ici : /m/chantiers, /m/chantiers/detail/12 */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { EmptyState } from '../../../sdk/components';
import { isAdmin, setPageTitle, tr, trServer } from '../../../sdk/ui';

import { contextOf, editPageOf, findPage, liveApps, liveUrl } from './apps';
import { useLiveCode } from './code';
import ModuleFrame from './ModuleFrame.vue';

const route = useRoute();
const router = useRouter();
const id = computed(() => String(route.params.module));
const app = computed(() => liveApps.value.find((other) => other.id === id.value));
const { code, error, load } = useLiveCode(app);

const parts = computed(() => [route.params.rest ?? []].flat().filter(Boolean));
const place = computed(() => app.value && findPage(app.value.pages, parts.value));
const context = computed(() =>
  contextOf(id.value, {
    view: `page:${place.value?.page.path ?? ''}`,
    rest: place.value?.rest ?? [],
    query: Object.fromEntries(
      Object.entries(route.query).map(([key, value]) => [key, String(value ?? '')]),
    ),
  }),
);
watch(
  // Le routeur remet le titre de la zone à chaque adresse
  () => [place.value?.page.label, route.path] as const,
  ([label]) => label && setPageTitle(trServer(label)),
  { immediate: true, flush: 'post' },
);

/** Il s'est arrêté en route : on le dit au-dessus, sans cacher ce qui marche encore */
const problem = ref('');
watch([() => route.path, code], () => (problem.value = ''));
</script>

<template>
  <section class="app-page">
    <p v-if="problem" class="notice danger" role="alert">
      {{ tr('Ce module a rencontré une erreur : {reason}', { reason: problem }) }}
      <button v-if="isAdmin" type="button" class="btn sm" @click="router.push(editPageOf(id))">
        {{ tr('Le corriger') }}
      </button>
    </p>
    <EmptyState
      v-if="!app"
      :title="tr('Ce module n’est pas allumé.')"
      :text="tr('Un administrateur l’allume dans Réglages, Modules.')"
    />
    <EmptyState
      v-else-if="!app.pages.length"
      :title="tr('Cette page est réservée aux administrateurs.')"
    />
    <EmptyState v-else-if="error" :title="tr('Ce module ne s’ouvre pas.')" :text="error">
      <button type="button" class="btn" @click="load">{{ tr('Réessayer') }}</button>
    </EmptyState>
    <ModuleFrame
      v-else-if="code"
      :id="id"
      :key="id"
      :title="trServer(app.name)"
      :code="code"
      :context="context"
      :address="liveUrl(id)"
      @error="problem = $event.message"
    />
  </section>
</template>

<style scoped>
.app-page {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.notice {
  flex: none;
  margin: var(--s4) var(--s5) 0;
}
</style>
