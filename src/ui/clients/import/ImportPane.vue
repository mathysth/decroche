<script setup lang="ts">
/**
 * Import clients: a file dropped or chosen, or pasted text, in the same area. We say what was recognized before
 * importing, then what became of each line.
 */
import { computed, nextTick, ref } from 'vue';

import { quoted, tr } from '../../../shared/i18n';
import type { Journey } from '../../../shared/outbox';
import type { ImportReport } from '../../../shared/types';
import { api, errorMessage } from '../../api';
import AddClientDialog from '../AddClientDialog.vue';
import Icon from '../../components/Icon.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import { displayPhone, grouped, inWords, plural } from '../../format';
import PaneHead from '../../layout/PaneHead.vue';
import { hostOf, loadLeads } from '../../leads';
import { refreshSummary } from '../../summary';
import JourneyField from '../../components/JourneyField.vue';
import { whereNext } from './next';
import ImportResult from './ImportResult.vue';
import { decodeFile, isUsable, readImport } from './read-import';
import { useDrop } from './use-drop';

/** Where we came from, on phones */
defineProps<{ back: string; backLabel: string }>();

/** The server drops lines beyond that: it has to be said beforehand */
const MAX_ROWS = 5000;
/** Beyond that, the server refuses the upload */
const MAX_BYTES = 10_000_000;

const FIELDS = {
  name: tr('the name'),
  website: tr('the website'),
  email: tr('the email'),
  phone: tr('the phone number'),
  city: tr('the city'),
  notes: tr('the notes'),
};

const text = ref('');
const fileName = ref('');
const autoCollect = ref(true);
const journey = ref<Journey>('call_first');
const busy = ref(false);
const error = ref('');
const report = ref<ImportReport | null>(null);
const adding = ref(false);

/* ---- What I'm given ------------------------------------------------------------------------------------------------------ */
const field = ref<HTMLTextAreaElement | null>(null);
/** Last chosen file: reading an older one no longer counts */
let turn = 0;
function clear(): void {
  turn += 1;
  [text.value, fileName.value, error.value] = ['', '', ''];
}
async function take(file: File | undefined): Promise<void> {
  if (!file || busy.value) return;
  clear();
  report.value = null;
  const mine = turn;
  const name = quoted(file.name);
  if (file.size > MAX_BYTES) {
    error.value = tr('{name} is too big for me. Split it in two.', { name });
    return;
  }
  // A folder dropped here isn't read
  const bytes = await file.arrayBuffer().catch(() => null);
  if (mine !== turn) return;
  const content = bytes && decodeFile(bytes);
  if (content === null)
    error.value = tr(
      'I can’t read {name}. Save it as CSV, or copy its cells and paste them here.',
      { name },
    );
  else [text.value, fileName.value] = [content, file.name];
}
function choose(event: Event): void {
  const input = event.target as HTMLInputElement;
  void take(input.files?.[0]);
  input.value = '';
}

const dragging = useDrop((file) => void take(file));

/* ---- What I read in it --------------------------------------------------------------------------------------------------- */
const reading = computed(() => readImport(text.value));
const rows = computed(() => reading.value?.rows.length ?? 0);
const usable = computed(() => !!reading.value && rows.value > 0 && isUsable(reading.value));
const what = computed(() =>
  reading.value?.kind === 'addresses'
    ? grouped(plural(rows.value, 'website address', 'website addresses'))
    : grouped(plural(rows.value, 'row')),
);
const seen = computed(() => {
  if (!reading.value) return '';
  if (reading.value.kind === 'addresses') return tr('I can see {what}.', { what: what.value });
  return tr('I can see {what}, with {fields}.', {
    what: what.value,
    fields: inWords(reading.value.fields.map((name) => FIELDS[name])),
  });
});
/** The first line as it will be stored: a column mistaken for another shows right away */
const first = computed(() => {
  const row = reading.value?.kind === 'table' ? reading.value.rows[0] : undefined;
  return [row?.name, hostOf(row?.website), row?.email, displayPhone(row?.phone), row?.city]
    .filter(Boolean)
    .join(', ');
});

/* ---- What it gives ------------------------------------------------------------------------------------------------------- */
async function submit(): Promise<void> {
  if (!reading.value || !usable.value || busy.value) return;
  const { kind, text: content } = reading.value;
  const options = { text: content, autoCollect: autoCollect.value, journey: journey.value };
  busy.value = true;
  error.value = '';
  try {
    if (kind === 'addresses') report.value = await api.post<ImportReport>('/import/urls', options);
    else {
      const file = fileName.value.slice(0, 200) || undefined;
      const answer = await api.post<{ report: ImportReport }>('/import/csv', {
        ...options,
        fileName: file,
      });
      report.value = answer.report;
    }
    void loadLeads();
    void refreshSummary();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
const added = computed(() => report.value?.created.length ?? 0);
const outcome = computed(() => {
  if (!added.value) return tr('No one new in this list.');
  const done = tr('Done, {clients}.', {
    clients: grouped(plural(added.value, 'client added', 'clients added')),
  });
  return autoCollect.value && reading.value?.fields.includes('website')
    ? `${done} ${tr('I’m reading their websites, their profiles will fill in on their own.')}`
    : done;
});

const next = computed(() => whereNext(journey.value));

async function restart(): Promise<void> {
  report.value = null;
  clear();
  await nextTick();
  field.value?.focus();
}
</script>

<template>
  <PaneHead :back="back" :back-label="backLabel" :title="tr('Import a file')" />
  <div class="scroll">
    <div v-if="report" class="flow thread">
      <p class="me">{{ fileName || what }}</p>
      <p class="them" role="status">{{ outcome }}</p>
      <ImportResult :report="report" />
      <div class="row">
        <RouterLink v-if="added" class="btn primary" :to="next.to">{{ next.label }}</RouterLink>
        <button type="button" class="btn" @click="restart">
          {{ tr('Import something else') }}
        </button>
      </div>
    </div>

    <form v-else class="flow thread" @submit.prevent="submit">
      <p class="them">
        {{
          tr(
            'Give me your list: a CSV file, website addresses or a copied table. I’ll skip the ones you already have and the ones we no longer contact.',
          )
        }}
      </p>

      <div class="zone" :class="{ dragging }">
        <p v-if="fileName" class="file">
          <Icon name="file" :size="20" />
          <span class="grow">{{ fileName }}</span>
          <button type="button" class="link small" @click="clear">{{ tr('Remove') }}</button>
        </p>
        <textarea
          v-else
          ref="field"
          v-model="text"
          rows="6"
          :aria-label="tr('Your list')"
          :placeholder="tr('Paste your list here, one client per line')"
        ></textarea>
        <label class="choose">
          <span class="btn">{{ fileName ? tr('Choose another file') : tr('Choose a file') }}</span>
          <span class="muted small on-desk">{{ tr('or drop it here') }}</span>
          <input
            type="file"
            class="sr-only"
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            @change="choose"
          />
        </label>
      </div>
      <p v-if="error" class="notice danger" role="alert">{{ error }}</p>

      <div v-if="reading" class="them" role="status">
        <template v-if="usable">
          <p>{{ seen }}</p>
          <p v-if="first">{{ tr('The first line: {first}.', { first }) }}</p>
          <p v-if="rows > MAX_ROWS">
            {{
              grouped(
                tr('I’ll take the first {max}, give me the rest afterwards.', {
                  max: MAX_ROWS,
                }),
              )
            }}
          </p>
        </template>
        <p v-else-if="rows">
          {{
            tr(
              'I can’t see a name, website, email or phone number. Write it at the top of each column and give me the list again.',
            )
          }}
        </p>
        <p v-else>{{ tr('I can only see the column headings, the lines are missing.') }}</p>
      </div>

      <template v-if="usable">
        <div class="cells">
          <div class="cell">
            <span class="label"
              >{{ tr('Read their websites straight away')
              }}<small>{{
                tr('I fill in their profiles. It counts towards this month’s AI budget.')
              }}</small></span
            >
            <UiSwitch v-model="autoCollect" :aria-label="tr('Read their websites straight away')" />
          </div>
          <div class="cell column">
            <JourneyField v-model="journey" :label="tr('To start with')" />
          </div>
        </div>
        <button type="submit" class="btn primary" :disabled="busy">
          {{ busy ? tr('Importing…') : tr('Import {what}', { what }) }}
        </button>
      </template>

      <p v-if="!reading" class="muted small">
        {{ tr('Just one client?') }}
        <button type="button" class="link" @click="adding = true">
          {{ tr('Add them by hand') }}
        </button>
      </p>
    </form>
  </div>
  <AddClientDialog v-if="adding" @close="adding = false" />
</template>

<style scoped>
.thread {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--s4);
}

.zone {
  align-self: stretch;
  padding: 6px;
  border-radius: var(--r-xl);
  background: var(--sunken);
}

.zone:focus-within,
.dragging {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

textarea,
textarea:focus {
  display: block;
  min-height: 132px;
  max-height: 40vh;
  padding: 14px 16px 8px;
  outline: none;
  background: none;
  resize: none;
  field-sizing: content;
}

.file {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 14px 10px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.choose {
  display: flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  padding: 0 6px 6px 8px;
  cursor: pointer;
}

.zone .btn {
  background: var(--surface);
}

.choose:hover .btn {
  background: var(--raised);
}

.choose:focus-within .btn {
  outline: 2px solid var(--text);
  outline-offset: 2px;
}

.them p + p {
  margin-top: 4px;
}

.cells {
  align-self: stretch;
}

@media (hover: none) {
  .on-desk {
    display: none;
  }
}
</style>
