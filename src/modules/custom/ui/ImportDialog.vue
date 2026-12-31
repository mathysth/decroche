<script setup lang="ts">
/** Un CSV dans un module : on lit d'abord, on dit ce qui rentre et ce qui coince, puis on ajoute */
import { computed, ref } from 'vue';

import { FormDialog, Icon } from '../../../sdk/components';
import { api, decodeFile, errorMessage, isSingular, toast, tr, trServer } from '../../../sdk/ui';

import type { CustomModule } from '../shared/definition';
import type { ImportReport } from '../shared/entries';
import { API, numberText } from './modules';

const props = defineProps<{ module: CustomModule }>();
const emit = defineEmits<{ done: []; close: [] }>();

const text = ref('');
const name = ref('');
const report = ref<ImportReport | null>(null);
const error = ref('');
const SHOWN = 5;

const send = (write: boolean) =>
  api.post<ImportReport>(`${API}/${props.module.id}/import`, { text: text.value, write });
async function choose(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  report.value = null;
  error.value = '';
  name.value = file.name;
  try {
    const read = decodeFile(await file.arrayBuffer());
    if (read === null) throw new Error(tr('Ce fichier n’est pas un CSV.'));
    text.value = read;
    report.value = await send(false);
  } catch (e) {
    error.value = errorMessage(e);
  }
}
const ignored = computed(() =>
  (report.value?.columns ?? []).filter(({ field, header }) => !field && header),
);
async function save(): Promise<void> {
  const { added } = await send(true);
  toast(tr('{count} {count:ligne ajoutée|lignes ajoutées}', { count: added }));
  emit('done');
  emit('close');
}
const label = computed(() =>
  report.value?.added
    ? isSingular(report.value.added)
      ? tr('Ajouter une ligne')
      : tr('Ajouter {total} lignes', { total: numberText(report.value.added) })
    : tr('Ajouter'),
);
</script>

<template>
  <FormDialog
    :title="tr('Importer un CSV')"
    :hint="
      tr('Une ligne de titres, avec les noms de tes champs. Le plus simple : pars d’un export.')
    "
    :submit-label="label"
    :submit="save"
    :disabled="!report?.added"
    @close="emit('close')"
  >
    <label class="choose">
      <span class="btn"><Icon name="upload" :size="17" />{{ tr('Choisir un fichier') }}</span>
      <span class="muted small ellipsis">{{ name }}</span>
      <input type="file" class="sr-only" accept=".csv,text/csv,text/plain" @change="choose" />
    </label>
    <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
    <div v-if="report" class="stack" role="status">
      <p>
        {{
          tr('{ready} sur {total} {total:ligne est prête|lignes sont prêtes}.', {
            ready: report.added,
            total: report.total,
          })
        }}
      </p>
      <p v-if="ignored.length" class="muted small">
        {{
          tr('Colonnes laissées de côté : {names}.', {
            names: ignored.map(({ header }) => header).join(', '),
          })
        }}
      </p>
      <ul v-if="report.problems.length" class="list-plain small problems">
        <li v-for="problem in report.problems.slice(0, SHOWN)" :key="problem.line">
          {{
            tr('Ligne {line}, {field} : {reason}', {
              line: problem.line,
              field: problem.field,
              reason: trServer(problem.reason),
            })
          }}
        </li>
        <li v-if="report.problems.length > SHOWN" class="muted">
          {{ tr('Et {more} autres.', { more: report.problems.length - SHOWN }) }}
        </li>
      </ul>
    </div>
  </FormDialog>
</template>

<style scoped>
.choose {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-width: 0;
}

.choose:has(:focus-visible) .btn {
  outline: 2px solid var(--text);
  outline-offset: 2px;
}

.problems {
  display: grid;
  gap: 4px;
  overflow-wrap: anywhere;
}
</style>
