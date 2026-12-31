<script setup lang="ts">
/**
 * Importer des clients : un fichier déposé ou choisi, ou du texte collé, dans la même zone. On dit ce qu'on a
 * reconnu avant d'importer, puis ce que chaque ligne est devenue.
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

/** D'où on vient, sur téléphone */
defineProps<{ back: string; backLabel: string }>();

/** Le serveur laisse tomber les lignes au-delà : il faut le dire avant */
const MAX_ROWS = 5000;
/** Au-delà, le serveur refuse l'envoi */
const MAX_BYTES = 10_000_000;

const FIELDS = {
  name: tr('le nom'),
  website: tr('le site'),
  email: tr('l’e-mail'),
  phone: tr('le téléphone'),
  city: tr('la ville'),
  notes: tr('les notes'),
};

const text = ref('');
const fileName = ref('');
const autoCollect = ref(true);
const journey = ref<Journey>('call_first');
const busy = ref(false);
const error = ref('');
const report = ref<ImportReport | null>(null);
const adding = ref(false);

/* ---- Ce qu'on me donne --------------------------------------------------------------------------------------------------- */
const field = ref<HTMLTextAreaElement | null>(null);
/** Dernier fichier choisi : la lecture d'un plus ancien ne compte plus */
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
    error.value = tr('{name} est trop lourd pour moi. Coupe-le en deux.', { name });
    return;
  }
  // Un dossier lâché ici ne se lit pas
  const bytes = await file.arrayBuffer().catch(() => null);
  if (mine !== turn) return;
  const content = bytes && decodeFile(bytes);
  if (content === null)
    error.value = tr(
      'Je ne sais pas lire {name}. Enregistre-le en CSV, ou copie ses cases et colle-les ici.',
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

/* ---- Ce que j'y lis ------------------------------------------------------------------------------------------------------ */
const reading = computed(() => readImport(text.value));
const rows = computed(() => reading.value?.rows.length ?? 0);
const usable = computed(() => !!reading.value && rows.value > 0 && isUsable(reading.value));
const what = computed(() =>
  reading.value?.kind === 'addresses'
    ? grouped(plural(rows.value, 'adresse de site', 'adresses de sites'))
    : grouped(plural(rows.value, 'ligne')),
);
const seen = computed(() => {
  if (!reading.value) return '';
  if (reading.value.kind === 'addresses') return tr('Je vois {what}.', { what: what.value });
  return tr('Je vois {what}, avec {fields}.', {
    what: what.value,
    fields: inWords(reading.value.fields.map((name) => FIELDS[name])),
  });
});
/** La première ligne telle qu'elle sera rangée : une colonne prise pour une autre se voit tout de suite */
const first = computed(() => {
  const row = reading.value?.kind === 'table' ? reading.value.rows[0] : undefined;
  return [row?.name, hostOf(row?.website), row?.email, displayPhone(row?.phone), row?.city]
    .filter(Boolean)
    .join(', ');
});

/* ---- Ce que ça donne ----------------------------------------------------------------------------------------------------- */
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
  if (!added.value) return tr('Personne de nouveau dans cette liste.');
  const done = tr('C’est fait, {clients}.', {
    clients: grouped(plural(added.value, 'client ajouté', 'clients ajoutés')),
  });
  return autoCollect.value && reading.value?.fields.includes('website')
    ? `${done} ${tr('Je lis leurs sites, leurs fiches se remplissent toutes seules.')}`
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
  <PaneHead :back="back" :back-label="backLabel" :title="tr('Importer un fichier')" />
  <div class="scroll">
    <div v-if="report" class="flow thread">
      <p class="me">{{ fileName || what }}</p>
      <p class="them" role="status">{{ outcome }}</p>
      <ImportResult :report="report" />
      <div class="row">
        <RouterLink v-if="added" class="btn primary" :to="next.to">{{ next.label }}</RouterLink>
        <button type="button" class="btn" @click="restart">
          {{ tr('Importer autre chose') }}
        </button>
      </div>
    </div>

    <form v-else class="flow thread" @submit.prevent="submit">
      <p class="them">
        {{
          tr(
            'Donne-moi ta liste : un fichier CSV, des adresses de sites ou un tableau copié. Je laisse de côté ceux que tu as déjà et ceux qu’on ne contacte plus.',
          )
        }}
      </p>

      <div class="zone" :class="{ dragging }">
        <p v-if="fileName" class="file">
          <Icon name="file" :size="20" />
          <span class="grow">{{ fileName }}</span>
          <button type="button" class="link small" @click="clear">{{ tr('Retirer') }}</button>
        </p>
        <textarea
          v-else
          ref="field"
          v-model="text"
          rows="6"
          :aria-label="tr('Ta liste')"
          :placeholder="tr('Colle ta liste ici, un client par ligne')"
        ></textarea>
        <label class="choose">
          <span class="btn">{{
            fileName ? tr('Choisir un autre fichier') : tr('Choisir un fichier')
          }}</span>
          <span class="muted small on-desk">{{ tr('ou dépose-le ici') }}</span>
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
          <p v-if="first">{{ tr('La première ligne : {first}.', { first }) }}</p>
          <p v-if="rows > MAX_ROWS">
            {{
              grouped(
                tr('Je prends les {max} premières, redonne-moi les autres ensuite.', {
                  max: MAX_ROWS,
                }),
              )
            }}
          </p>
        </template>
        <p v-else-if="rows">
          {{
            tr(
              'Je ne vois ni nom, ni site, ni e-mail, ni téléphone. Écris-le en haut de chaque colonne et redonne-moi la liste.',
            )
          }}
        </p>
        <p v-else>{{ tr('Je ne vois que les titres des colonnes, il manque les lignes.') }}</p>
      </div>

      <template v-if="usable">
        <div class="cells">
          <div class="cell">
            <span class="label"
              >{{ tr('Lire leurs sites tout de suite')
              }}<small>{{
                tr('Je remplis leurs fiches. Ça compte dans le budget IA du mois.')
              }}</small></span
            >
            <UiSwitch v-model="autoCollect" :aria-label="tr('Lire leurs sites tout de suite')" />
          </div>
          <div class="cell column">
            <JourneyField v-model="journey" :label="tr('Pour commencer')" />
          </div>
        </div>
        <button type="submit" class="btn primary" :disabled="busy">
          {{ busy ? tr('J’importe…') : tr('Importer {what}', { what }) }}
        </button>
      </template>

      <p v-if="!reading" class="muted small">
        {{ tr('Un seul client ?') }}
        <button type="button" class="link" @click="adding = true">
          {{ tr('Ajoute-le à la main') }}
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
