<script setup lang="ts">
/**
 * « Pourquoi ils disent non, et qu'est-ce que je réponds ? » À gauche les raisons, chacune avec les clients qui l'ont
 * donnée ; à droite la conversation de celle qu'on choisit : leurs mots, puis ta réponse. En bas, ce qu'il reste à faire :
 * ceux dont on ne sait pas pourquoi, et ceux à retenter.
 */
import { computed, nextTick, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { EmptyState, Face, Fold, SectionPage } from '../../../sdk/components';
import {
  api,
  leads,
  PHONE_QUERY,
  revealInScrollArea,
  toast,
  tr,
  useMediaQuery,
} from '../../../sdk/ui';

import type { RefusalFilters as Filters, RefusalRow, RefusalTheme } from '../shared/refusals';
import MergeDialog from './MergeDialog.vue';
import { useRefusals } from './overview';
import ReasonDialog from './ReasonDialog.vue';
import ReasonThread from './ReasonThread.vue';
import {
  emptyTitle,
  EVERYTHING,
  filtersOf,
  headline,
  isEverything,
  mainReason,
  queryOf,
  SYNTHESIS,
  voicesOf,
  type ReasonChange,
  type Voice,
} from './reasons';
import RefusalFilters from './RefusalFilters.vue';
import ReviewComments from './ReviewComments.vue';
import TryAgain from './TryAgain.vue';
import Unexplained from './Unexplained.vue';

const route = useRoute();
const router = useRouter();

const inAddress = computed(() => filtersOf(route.query));
/** Ce qui trie la page. La raison ouverte n'en fait pas partie : passer de l'une à l'autre ne recharge rien. */
const filters = computed<Filters>(() => ({ ...inAddress.value, themeId: null }));
const setFilters = (next: Filters) => router.replace({ query: queryOf(next) });
/** La synthèse des mêmes refus, ou de ceux d'une seule raison */
const synthesisOf = (themeId: number | null) => ({
  path: SYNTHESIS,
  query: queryOf({ ...filters.value, themeId }),
});

const { overview, error, busy, queued, load, run } = useRefusals(() => filters.value);

/* ---- Raisons ------------------------------------------------------------------------------------------------------------ */
const summed = computed(() =>
  overview.value ? voicesOf(overview.value) : { voices: [], vague: [], people: 0 },
);
const candidatesOf = ({ theme }: Voice) =>
  (overview.value?.recontact ?? []).filter(({ themeId }) => themeId === theme.id);
/** Entendue sur la période, ou avec quelqu'un à recontacter */
const matters = (voice: Voice) => voice.count > 0 || candidatesOf(voice).length > 0;
const heard = computed(() => summed.value.voices.filter(matters));
const unheard = computed(() => summed.value.voices.filter((voice) => !matters(voice)));
const main = computed(() => mainReason(summed.value.voices));
const open = computed(
  () =>
    summed.value.voices.find(({ theme }) => theme.id === inAddress.value.themeId) ??
    heard.value[0] ??
    null,
);
const silent = computed(() => overview.value?.unexplained ?? []);
/** Tous ceux qui ont dit non, qu'on sache pourquoi ou pas */
const everyone = computed(() => summed.value.people + silent.value.length);
const unknown = computed(() => summed.value.vague.length + silent.value.length);
const intro = computed(() =>
  [
    main.value &&
      tr('{count} sur {total} te l’ont dit.', { count: main.value.count, total: everyone.value }),
    unknown.value &&
      tr('Pour {count} {count:client|clients}, on ne sait pas encore pourquoi.', {
        count: unknown.value,
      }),
  ]
    .filter(Boolean)
    .join(' '),
);
const later = computed(
  () => summed.value.voices.find(({ theme }) => theme.slug === 'bad_timing')?.rows ?? [],
);

const thread = ref<HTMLElement | null>(null);
const phone = useMediaQuery(PHONE_QUERY);
async function choose(themeId: number): Promise<void> {
  await setFilters({ ...filters.value, themeId });
  await nextTick();
  if (phone.value) revealInScrollArea(thread.value);
}

/* ---- Visages : un par client, c'est la longueur de la ligne qui compte ----------------------------------------------------- */
const FACES = 7;
const photos = computed(() => new Map(leads.value.map(({ id, photo }) => [id, photo])));
const nameOf = ({ leadName, leadId }: RefusalRow) =>
  leadName ?? tr('Client n° {id}', { id: leadId });

/* ---- Modifier les raisons ------------------------------------------------------------------------------------------------- */
const dialog = ref<
  { kind: 'edit'; theme?: RefusalTheme } | { kind: 'merge'; reason: Voice } | null
>(null);
const change = (theme: RefusalTheme, fields: ReasonChange, done: string) =>
  void run(() => api.patch(`/modules/refusals/themes/${theme.id}`, fields), done);
function saved(done: string): void {
  dialog.value = null;
  toast(done);
  void load();
}
function merged(into: number): void {
  dialog.value = null;
  toast(tr('Fusionnées'));
  void choose(into);
  void load();
}
const review = () => run(() => api.post('/modules/refusals/backfill'));
</script>

<template>
  <SectionPage :title="tr('Refus')" wide>
    <template v-if="everyone" #title
      ><h1>{{ headline(summed.voices, everyone) }}</h1></template
    >
    <template v-if="intro" #text>{{ intro }}</template>
    <template v-if="overview" #actions>
      <RouterLink :to="synthesisOf(null)" class="btn">{{ tr('Synthèse') }}</RouterLink>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <div v-if="!overview && !error" class="stack" aria-busy="true">
      <span v-for="n in 5" :key="n" class="skeleton"></span>
    </div>

    <template v-if="overview">
      <RefusalFilters
        :filters="filters"
        :cities="overview.cities"
        @change="setFilters({ ...$event, themeId: inAddress.themeId })"
      />
      <ReviewComments
        :batch="overview.backfill"
        :model="overview.model.reformulation"
        :queued="queued"
        :busy="busy"
        @review="review"
      />

      <div v-if="heard.length || open" class="why">
        <div class="reasons">
          <ol class="list-plain">
            <li v-for="voice in heard" :key="voice.theme.id">
              <button
                type="button"
                class="reason"
                :aria-current="voice.theme.id === open?.theme.id || undefined"
                @click="choose(voice.theme.id)"
              >
                <span class="label">{{ voice.label }}</span>
                <span class="num count">{{ voice.count }}</span>
                <span class="faces">
                  <Face
                    v-for="row in voice.rows.slice(0, FACES)"
                    :key="row.id"
                    :src="photos.get(row.leadId)"
                    :name="nameOf(row)"
                    :size="32"
                    :title="nameOf(row)"
                  />
                  <span v-if="voice.count > FACES" class="muted small"
                    >+{{ voice.count - FACES }}</span
                  >
                </span>
                <span v-if="voice.theme.status === 'pending'" class="muted small state">{{
                  tr('Nouvelle raison, à garder ou non.')
                }}</span>
                <span v-else-if="!voice.theme.solutionText" class="muted small state">{{
                  tr('Pas encore de réponse.')
                }}</span>
              </button>
            </li>
          </ol>
          <Fold
            v-if="unheard.length"
            :title="tr('Les autres raisons')"
            :count="unheard.length"
            small
          >
            <ul class="list-plain">
              <li v-for="voice in unheard" :key="voice.theme.id">
                <button
                  type="button"
                  class="reason quiet"
                  :aria-current="voice.theme.id === open?.theme.id || undefined"
                  @click="choose(voice.theme.id)"
                >
                  {{ voice.label }}
                </button>
              </li>
            </ul>
          </Fold>
          <button type="button" class="btn add" @click="dialog = { kind: 'edit' }">
            {{ tr('Ajouter une raison') }}
          </button>
        </div>
        <div v-if="open" ref="thread">
          <ReasonThread
            :key="open.theme.id"
            :voice="open"
            :candidates="candidatesOf(open)"
            @change="(fields, done) => change(open!.theme, fields, done)"
            @edit="dialog = { kind: 'edit', theme: open.theme }"
            @merge="dialog = { kind: 'merge', reason: open }"
            @synthesis="router.push(synthesisOf(open.theme.id))"
            @recontacted="load"
          />
        </div>
      </div>
      <EmptyState
        v-else-if="!everyone"
        :title="emptyTitle(filters)"
        :text="
          tr(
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
          {{ tr('Voir tous les refus') }}
        </button>
      </EmptyState>

      <div class="next">
        <TryAgain :later="later" />
        <Unexplained
          :vague="summed.vague"
          :silent="silent"
          :voices="summed.voices"
          @run="(action, done) => run(action, done)"
        />
      </div>
    </template>

    <ReasonDialog
      v-if="dialog?.kind === 'edit'"
      :theme="dialog.theme"
      @saved="saved"
      @close="dialog = null"
    />
    <MergeDialog
      v-if="dialog?.kind === 'merge'"
      :reason="dialog.reason"
      :reasons="summed.voices"
      @merged="merged"
      @close="dialog = null"
    />
  </SectionPage>
</template>

<style scoped>
.skeleton {
  height: 78px;
  border-radius: var(--r);
}

.why {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: var(--s8) 64px;
  align-items: start;
}

.reasons ol {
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
  transition: background-color var(--t-fast) var(--ease);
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

.faces {
  display: flex;
  align-items: center;
  grid-column: 1;
  gap: 0;
  margin-top: 6px;
}

.faces > * + * {
  margin-left: -7px;
}

.faces > .small {
  margin-left: 6px;
}

.faces :deep(.face) {
  outline: 2px solid var(--surface);
}

.reason[aria-current] .faces :deep(.face) {
  outline-color: var(--sunken);
}

.state {
  grid-column: 1 / -1;
  margin-top: 4px;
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

@media (max-width: 1100px) {
  .why {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
