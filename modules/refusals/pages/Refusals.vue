<script setup>
/**
 * “Why do they say no, and what do I answer?” The reasons on the left, and on the right the conversation of the
 * chosen one: their words, then your answer. At the bottom, what is left to do: the ones we do not know the reason
 * for, and the ones to try again.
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
/** What filters the page. The open reason is not part of it. */
const filters = computed(() => ({ ...chosen.value, reasonId: null }));

/* ---- Reasons ----------------------------------------------------------------------------------------------------- */
const summed = computed(() => voicesOf(data.value.reasons, data.value.rows, filters.value));
const candidatesOf = ({ reason }) =>
  toRecontact(reason, data.value.rows, data.value.recontacts, data.value.prospects);
const voices = computed(() =>
  summed.value.voices.map((voice) => ({ ...voice, candidates: candidatesOf(voice) })),
);
/** Heard during the period, or with someone to contact again */
const matters = ({ rows, candidates }) => rows.length > 0 || candidates.length > 0;
const heard = computed(() => voices.value.filter(matters));
const unheard = computed(() => voices.value.filter((voice) => !matters(voice)));
const open = computed(
  () =>
    voices.value.find(({ reason }) => reason.id === chosen.value.reasonId) ??
    heard.value[0] ??
    null,
);
/** They said no, and nothing says why */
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

/* ---- The answer in one sentence ---------------------------------------------------------------------------------- */
const everyone = computed(() => (data.value ? summed.value.people + silent.value.length : 0));
const main = computed(() => (data.value ? mainVoice(voices.value) : null));
const title = computed(() => {
  if (main.value) return t('They mostly say {reason}.', { reason: quoted(main.value.reason.name) });
  return everyone.value
    ? t('{count} {count:client|clients} said no.', { count: everyone.value })
    : t('Refusals');
});
const intro = computed(() => {
  const unknown = data.value ? summed.value.vague.length + silent.value.length : 0;
  return [
    main.value &&
      t('{count} out of {total} told you so.', {
        count: main.value.rows.length,
        total: everyone.value,
      }),
    unknown && t('For {count} {count:client|clients}, we don’t know why yet.', { count: unknown }),
  ]
    .filter(Boolean)
    .join(' ');
});

const thread = ref(null);
async function choose(reasonId) {
  await setFilters({ ...filters.value, reasonId });
  await nextTick();
  // On a phone, it opens below the list
  if (matchMedia('(max-width: 1100px)').matches) thread.value?.scrollIntoView({ block: 'start' });
}
const synthesis = (reasonId = null) =>
  core.ui.go({ to: `synthesis${queryOf({ ...filters.value, reasonId })}` });

/* ---- Change the reasons ------------------------------------------------------------------------------------------ */
const NAMES = 6;
/** “Alma, North Studio and 3 others” */
const namesOf = (rows) => {
  const names = rows.slice(0, NAMES).map(({ client }) => client.name);
  const more = rows.length - names.length;
  return more
    ? t('{names} and {count} {count:other|others}', { names: names.join(', '), count: more })
    : names.join(', ');
};
/** “edit”, “add” or “merge” */
const dialog = ref(null);
const save = async ({ id }, fields, done) =>
  (await attempt(() => change('reasons', id, fields), done)) && reload();
function saved(done) {
  dialog.value = null;
  core.ui.toast({ text: done });
  void reload();
}
async function merged(into) {
  saved(t('Merged'));
  await choose(into);
}
</script>

<template>
  <Page :title="title" :text="intro">
    <template v-if="data" #actions>
      <button type="button" class="btn" @click="synthesis()">{{ t('Summary') }}</button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Try again') }}</button>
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
                  t('New reason, to keep or not.')
                }}</span>
                <span v-else-if="!voice.reason.solutionText" class="muted small state">{{
                  t('No reply yet.')
                }}</span>
              </button>
            </li>
          </ol>
          <Fold v-if="unheard.length" :title="t('Other reasons')" :count="unheard.length" small>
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
            {{ t('Add a reason') }}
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
            'When a client isn’t interested, note what they told you at the end of the call. I sort the reason here.',
          )
        "
      >
        <button
          v-if="!isEverything(filters)"
          type="button"
          class="btn"
          @click="setFilters(EVERYTHING)"
        >
          {{ t('See all refusals') }}
        </button>
        <button type="button" class="btn ghost" @click="dialog = 'add'">
          {{ t('Add a reason') }}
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
