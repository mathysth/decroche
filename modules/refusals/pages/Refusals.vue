<script setup>
/**
 * « Pourquoi ils disent non, et qu'est-ce que je réponds ? » À gauche les raisons, à droite la conversation de celle qu'on
 * choisit : leurs mots, puis ta réponse. En bas, ce qu'il reste à faire : ceux dont on ne sait pas pourquoi, et ceux à
 * retenter.
 */
import { computed, nextTick, ref } from 'vue';
import { core, t } from 'decroche';

import { change, list } from '../data.js';
import CatchUp from '../parts/CatchUp.vue';
import Filters from '../parts/Filters.vue';
import MergeDialog from '../parts/MergeDialog.vue';
import Reason from '../parts/Reason.vue';
import ReasonDialog from '../parts/ReasonDialog.vue';
import TryAgain from '../parts/TryAgain.vue';
import Unexplained from '../parts/Unexplained.vue';
import {
  comparable,
  EVERYTHING,
  isEverything,
  LATER,
  mainVoice,
  queryOf,
  toRecontact,
  voicesOf,
} from '../refusals.js';
import { attempt, emptyTitle, quoted, useRefusals } from '../store.js';

const {
  data,
  error,
  reload,
  filters: chosen,
  setFilters,
} = useRefusals(async () => {
  const [recontacts, prospects, refused, opposed] = await Promise.all([
    list('recontacts'),
    core.clients.list({ prospects: true, limit: 2000 }),
    core.clients.list({ role: 'pas_interesse', limit: 2000 }),
    core.clients.list({ role: 'ne_plus_contacter', limit: 2000 }),
  ]);
  return { recontacts, prospects: new Set(prospects.map(({ id }) => id)), refused, opposed };
});
/** Ce qui trie la page. La raison ouverte n'en fait pas partie. */
const filters = computed(() => ({ ...chosen.value, reasonId: null }));

/* ---- Raisons ---------------------------------------------------------------------------------------------------------------- */
const summed = computed(() => voicesOf(data.value.reasons, data.value.rows, filters.value));
const candidatesOf = ({ reason }) =>
  toRecontact(reason, data.value.rows, data.value.recontacts, data.value.prospects);
const voices = computed(() =>
  summed.value.voices.map((voice) => ({ ...voice, candidates: candidatesOf(voice) })),
);
/** Entendue sur la période, ou avec quelqu'un à recontacter */
const matters = ({ rows, candidates }) => rows.length > 0 || candidates.length > 0;
const heard = computed(() => voices.value.filter(matters));
const unheard = computed(() => voices.value.filter((voice) => !matters(voice)));
const open = computed(
  () =>
    voices.value.find(({ reason }) => reason.id === chosen.value.reasonId) ??
    heard.value[0] ??
    null,
);
/** Ils ont dit non, et rien ne dit pourquoi */
const silent = computed(() => {
  const { rows, refused, opposed } = data.value;
  const explained = new Set(rows.map(({ clientId }) => clientId));
  const { activity, city } = filters.value;
  return [...refused, ...opposed].filter(
    (client) =>
      !explained.has(client.id) &&
      (!activity || client.activity === activity) &&
      (!city || comparable(client.city) === comparable(city)),
  );
});
const later = computed(() => voices.value.find(({ reason }) => reason.slug === LATER)?.rows ?? []);

/* ---- La réponse en une phrase -------------------------------------------------------------------------------------------------- */
const everyone = computed(() => (data.value ? summed.value.people + silent.value.length : 0));
const main = computed(() => (data.value ? mainVoice(voices.value) : null));
const title = computed(() => {
  if (main.value)
    return t('Ils te disent surtout {reason}.', { reason: quoted(main.value.reason.name) });
  return everyone.value
    ? t('{count} {count:client t’a|clients t’ont} dit non.', { count: everyone.value })
    : t('Refus');
});
const intro = computed(() => {
  const unknown = data.value ? summed.value.vague.length + silent.value.length : 0;
  return [
    main.value &&
      t('{count} sur {total} te l’ont dit.', {
        count: main.value.rows.length,
        total: everyone.value,
      }),
    unknown &&
      t('Pour {count} {count:client|clients}, on ne sait pas encore pourquoi.', { count: unknown }),
  ]
    .filter(Boolean)
    .join(' ');
});

const thread = ref(null);
async function choose(reasonId) {
  await setFilters({ ...filters.value, reasonId });
  await nextTick();
  // Sur un téléphone, elle s'ouvre sous la liste
  if (matchMedia('(max-width: 1100px)').matches) thread.value?.scrollIntoView({ block: 'start' });
}
const synthesis = (reasonId = null) =>
  core.ui.go({ to: `synthesis${queryOf({ ...filters.value, reasonId })}` });

/* ---- Modifier les raisons -------------------------------------------------------------------------------------------------------- */
const NAMES = 6;
/** « Alma, Studio Nord et 3 autres » */
const namesOf = (rows) => {
  const names = rows.slice(0, NAMES).map(({ client }) => client.name);
  const more = rows.length - names.length;
  return more
    ? t('{names} et {count} {count:autre|autres}', { names: names.join(', '), count: more })
    : names.join(', ');
};
/** « edit », « add » ou « merge » */
const dialog = ref(null);
const save = async ({ id }, fields, done) =>
  (await attempt(() => change('reasons', id, fields), done)) && reload();
function saved(done) {
  dialog.value = null;
  core.ui.toast({ text: done });
  void reload();
}
async function merged(into) {
  saved(t('Fusionnées'));
  await choose(into);
}
</script>

<template>
  <Page :title="title" :text="intro">
    <template v-if="data" #actions>
      <button type="button" class="btn" @click="synthesis()">{{ t('Synthèse') }}</button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else-if="!data" />

    <template v-if="data">
      <Filters
        :filters="filters"
        :cities="data.cities"
        :kinds="data.kinds"
        @change="setFilters({ ...$event, reasonId: chosen.reasonId })"
      />
      <CatchUp :rows="data.rows" :count="data.toRead" />

      <div v-if="open" class="why">
        <div>
          <ol class="list-plain">
            <li v-for="voice in heard" :key="voice.reason.id">
              <button
                type="button"
                class="reason"
                :aria-current="voice.reason.id === open.reason.id || undefined"
                @click="choose(voice.reason.id)"
              >
                <span class="label">{{ voice.reason.name }}</span>
                <span class="num count">{{ voice.rows.length }}</span>
                <span v-if="voice.rows.length" class="muted small">{{ namesOf(voice.rows) }}</span>
                <span v-if="voice.reason.status === 'proposed'" class="muted small state">{{
                  t('Nouvelle raison, à garder ou non.')
                }}</span>
                <span v-else-if="!voice.reason.solutionText" class="muted small state">{{
                  t('Pas encore de réponse.')
                }}</span>
              </button>
            </li>
          </ol>
          <Fold
            v-if="unheard.length"
            :title="t('Les autres raisons')"
            :count="unheard.length"
            small
          >
            <ul class="list-plain">
              <li v-for="{ reason } in unheard" :key="reason.id">
                <button
                  type="button"
                  class="reason quiet"
                  :aria-current="reason.id === open.reason.id || undefined"
                  @click="choose(reason.id)"
                >
                  {{ reason.name }}
                </button>
              </li>
            </ul>
          </Fold>
          <button type="button" class="btn add" @click="dialog = 'add'">
            {{ t('Ajouter une raison') }}
          </button>
        </div>
        <div ref="thread" class="opened">
          <Reason
            :key="open.reason.id"
            :voice="open"
            :candidates="open.candidates"
            @change="(fields, done) => save(open.reason, fields, done)"
            @edit="dialog = 'edit'"
            @merge="dialog = 'merge'"
            @synthesis="synthesis(open.reason.id)"
            @recontacted="reload"
          />
        </div>
      </div>
      <Empty
        v-else-if="!everyone"
        :title="emptyTitle(filters)"
        :text="
          t(
            'Quand un client n’est pas intéressé, note ce qu’il t’a dit à la fin de l’appel. Je range la raison ici.',
          )
        "
      >
        <button
          v-if="!isEverything(filters)"
          type="button"
          class="btn"
          @click="setFilters(EVERYTHING)"
        >
          {{ t('Voir tous les refus') }}
        </button>
        <button type="button" class="btn ghost" @click="dialog = 'add'">
          {{ t('Ajouter une raison') }}
        </button>
      </Empty>

      <div class="next">
        <TryAgain :clients="data.refused" :later="later" @changed="reload" />
        <Unexplained
          :vague="summed.vague"
          :silent="silent"
          :reasons="voices.map(({ reason }) => reason)"
          @changed="reload"
        />
      </div>
    </template>

    <ReasonDialog
      v-if="dialog === 'add' || dialog === 'edit'"
      :reason="dialog === 'edit' ? open.reason : undefined"
      :reasons="data.reasons"
      @saved="saved"
      @close="dialog = null"
    />
    <MergeDialog
      v-if="dialog === 'merge'"
      :reason="open.reason"
      :voices="voices"
      @merged="merged"
      @close="dialog = null"
    />
  </Page>
</template>

<style scoped>
.why {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: var(--s8) 64px;
  align-items: start;
}

ol {
  margin: 0 calc(-1 * var(--s4)) var(--s4);
}

.reason {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px var(--s4);
  align-items: center;
  width: 100%;
  padding: var(--s4);
  border: 0;
  border-radius: 20px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.reason:hover {
  background: var(--hover);
}

.reason[aria-current] {
  background: var(--sunken);
}

.label {
  font-size: var(--fs-18);
  font-weight: 600;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}

.count {
  grid-row: 1 / span 2;
  grid-column: 2;
  font-size: 44px;
  font-weight: 650;
  line-height: 1;
}

.state {
  grid-column: 1 / -1;
}

.quiet {
  display: block;
  min-height: 44px;
  padding: 10px var(--s3);
}

.add {
  margin-top: var(--s4);
}

.next {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
  gap: var(--s10) 64px;
  align-items: start;
  margin-top: 64px;
}

.opened {
  scroll-margin-top: var(--s4);
}

@media (max-width: 1100px) {
  .why {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
