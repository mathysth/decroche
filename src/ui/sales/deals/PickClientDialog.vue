<script setup lang="ts">
/**
 * Pour qui est cette vente : on tape quelques lettres, ou on reprend un des derniers clients ouverts. S'il n'est pas
 * encore dans la liste, on l'ajoute avec ce qu'on vient de taper, sans quitter la vente.
 */
import { computed, nextTick, ref, watch } from 'vue';

import { quoted, tr } from '../../../shared/i18n';
import type { ImportReport, LeadDetail, LeadSummary } from '../../../shared/types';
import { api, errorMessage } from '../../api';
import Face from '../../brand/Face.vue';
import { readPasted } from '../../clients/pasted';
import { factsOf } from '../../clients/words';
import Icon from '../../components/Icon.vue';
import { useModal } from '../../components/ui/modal';
import { uid } from '../../components/ui/popover';
import { useClientSearch } from '../../layout/client-search';
import { leadName, leads, leadsError, recentIds, upsertLead } from '../../leads';
import { revealInScrollArea } from '../../scroll';
import { refreshSummary } from '../../summary';

/** `title` : la question posée, si « C'est pour qui ? » ne dit pas assez */
defineProps<{ title?: string }>();
const emit = defineEmits<{ pick: [lead: LeadSummary]; close: [] }>();

/** Tout tient sans défiler, avec « Ajouter … » dessous */
const MAX_SHOWN = 5;

const query = ref('');
const typed = computed(() => query.value.trim());
const { clients, looking } = useClientSearch(typed);
const recent = computed(() =>
  recentIds.value.flatMap((id) => leads.value.find((lead) => lead.id === id) ?? []),
);
const shown = computed(() => (typed.value ? clients.value : recent.value).slice(0, MAX_SHOWN));
/** Au-dessus de la liste ; rien quand les noms trouvés parlent d'eux-mêmes */
const caption = computed(() => {
  if (!typed.value)
    return shown.value.length
      ? tr('Derniers ouverts')
      : tr('Tape son nom. S’il n’est pas encore dans ta liste, tu l’ajoutes d’ici.');
  if (shown.value.length) return '';
  return looking.value ? tr('Je cherche…') : tr('Personne avec ces mots.');
});

/* ---- Choisir une ligne --------------------------------------------------------------------------------------------------- */
/** Un client, ou « Ajouter … », toujours la dernière */
type Row = number | 'add';
const rows = computed<Row[]>(() => {
  const ids = shown.value.map(({ id }) => id);
  return typed.value && !leadsError.value ? [...ids, 'add'] : ids;
});
/** Retenue par sa clé : une réponse du serveur ajoute des lignes sans déplacer le choix */
const chosen = ref<Row | null>(null);
const current = computed(() => rows.value.find((row) => row === chosen.value) ?? rows.value[0]);
const listId = uid('pick-client');
const idOf = (row: Row) => `${listId}-${row}`;

function take(row: Row | undefined): void {
  if (adding.value) return;
  const lead = shown.value.find(({ id }) => id === row);
  if (lead) emit('pick', lead);
  // Pas avant la réponse du serveur : il est peut-être déjà dans la liste
  else if (row === 'add' && !looking.value) void add();
}
function move(by: 1 | -1): void {
  if (!current.value) return;
  const count = rows.value.length;
  const next = rows.value[(rows.value.indexOf(current.value) + by + count) % count]!;
  chosen.value = next;
  void nextTick(() => revealInScrollArea(document.getElementById(idOf(next)), 'center'));
}
function onKey(event: KeyboardEvent): void {
  if (event.isComposing) return;
  if (event.key === 'Enter') take(current.value);
  else if (event.key === 'ArrowDown') move(1);
  else if (event.key === 'ArrowUp') move(-1);
  else return;
  event.preventDefault();
}

/* ---- L'ajouter ----------------------------------------------------------------------------------------------------------- */
const adding = ref(false);
const error = ref('');
watch(typed, () => {
  chosen.value = null;
  error.value = '';
});
async function add(): Promise<void> {
  adding.value = true;
  error.value = '';
  try {
    const row = readPasted(typed.value);
    // « 104 Factory » se lit comme une adresse : c'est pourtant son nom
    if (!Object.values(row).some(Boolean)) row.name = typed.value;
    const report = await api.post<ImportReport>('/import/rows', { rows: [row] });
    const id = report.created[0]?.id ?? report.duplicates[0]?.id;
    if (!id) throw new Error(refusedBecause(report));
    const lead = await api.get<LeadDetail>(`/leads/${id}`);
    upsertLead(lead);
    void refreshSummary();
    emit('pick', lead);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    adding.value = false;
  }
}
function refusedBecause(report: ImportReport): string {
  if (report.blocked.length) return tr('Il est dans « Ne plus contacter » : on ne l’appelle plus.');
  if (report.duplicates.length) return tr('Quelqu’un d’autre le suit déjà.');
  return tr('Il me faut au moins un nom, un site, un e-mail ou un numéro valable.');
}

/* ---- La fenêtre ---------------------------------------------------------------------------------------------------------- */
const root = ref<HTMLElement | null>(null);
const field = ref<HTMLInputElement | null>(null);
function close(): void {
  if (!adding.value) emit('close');
}
useModal(root, { close, first: () => field.value });
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="scrim" @mousedown.self.prevent="close">
      <div
        class="dialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${listId}-title`"
        tabindex="-1"
      >
        <h2 :id="`${listId}-title`">{{ title ?? tr('C’est pour qui ?') }}</h2>
        <input
          ref="field"
          v-model="query"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          :aria-controls="listId"
          :aria-activedescendant="current ? idOf(current) : undefined"
          :aria-labelledby="`${listId}-title`"
          :placeholder="tr('Son nom, sa ville ou son site')"
          maxlength="200"
          autocomplete="off"
          spellcheck="false"
          :readonly="adding"
          @keydown="onKey"
        />
        <div class="results">
          <p v-if="error || leadsError" class="danger-text small" role="alert">
            {{ error || leadsError }}
          </p>
          <p v-else-if="caption" class="muted small" role="status">{{ caption }}</p>
          <div :id="listId" role="listbox" :aria-labelledby="`${listId}-title`" @mousedown.prevent>
            <div
              v-for="lead in shown"
              :id="idOf(lead.id)"
              :key="lead.id"
              role="option"
              class="option"
              :class="{ active: lead.id === current }"
              :aria-selected="lead.id === current"
              @mousemove="chosen = lead.id"
              @click="take(lead.id)"
            >
              <Face :src="lead.photo" :name="leadName(lead)" :size="36" />
              <span class="grow">
                <span class="ellipsis name">{{ leadName(lead) }}</span>
                <span class="ellipsis muted small">{{ factsOf(lead) }}</span>
              </span>
            </div>
            <div
              v-if="rows.includes('add')"
              :id="idOf('add')"
              role="option"
              class="option"
              :class="{ active: current === 'add' }"
              :aria-selected="current === 'add'"
              :aria-disabled="adding || looking"
              @mousemove="chosen = 'add'"
              @click="take('add')"
            >
              <span class="plus"><Icon name="plus" :size="18" /></span>
              <span class="ellipsis name">{{
                adding
                  ? tr('Enregistrement…')
                  : tr('Ajouter {name} à tes clients', { name: quoted(typed) })
              }}</span>
            </div>
          </div>
        </div>
        <div class="actions">
          <button type="button" class="btn" :disabled="adding" @click="close">
            {{ tr('Annuler') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Hauteur fixe : la fenêtre ne saute pas à chaque lettre */
.results {
  height: 340px;
  margin: 0 -12px;
  overflow-y: auto;
}

.results > p {
  padding: 4px 12px;
}

.option {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-height: 52px;
  padding: 6px 12px;
  border-radius: var(--r);
  cursor: pointer;
}

.option.active {
  background: var(--sunken);
}

.option .grow {
  display: grid;
  line-height: 1.35;
}

.name {
  font-weight: 550;
}

/* Même place que le rond d'un client : les noms restent alignés */
.plus {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
}

@media (max-width: 860px) {
  /* Le clavier couvre le bas : la fenêtre prend toute la hauteur pour que les noms restent visibles au-dessus */
  .dialog {
    height: 100%;
  }

  .results {
    flex: 1;
    height: auto;
    min-height: 0;
  }
}
</style>
