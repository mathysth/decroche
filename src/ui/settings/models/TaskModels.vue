<script setup lang="ts">
/** Quel modèle fait quoi : une ligne par travail de l'IA, tous les fournisseurs dans la même liste */
import { computed, ref } from 'vue';

import {
  AI_PROVIDERS,
  AI_TASKS,
  type AiTask,
  type ModelCatalogEntry,
  type ModelChoice,
  type ModelSettingsResponse,
} from '../../../shared/types';
import { tr, trServer } from '../../../shared/i18n';
import UiSelect from '../../components/ui/UiSelect.vue';
import { moduleAiTasks } from '../../modules/registry';
import type { AiTaskRow } from '../../modules/types';
import OtherModelDialog from './OtherModelDialog.vue';
import { priceHint } from './prices';

const props = defineProps<{
  models: ModelSettingsResponse;
  save: (task: AiTask, choice: ModelChoice) => Promise<void>;
}>();
const emit = defineEmits<{ pick: [task: AiTask, choice: ModelChoice] }>();

const CORE: AiTaskRow[] = [
  {
    task: 'extraction',
    label: tr('Lire le site d’un client'),
    hint: tr('Elle y passe souvent : un modèle économique suffit.'),
  },
  {
    task: 'writing',
    label: tr('Écrire pour toi'),
    hint: tr('E-mails, scripts d’appel, résumés'),
  },
];
const rows = computed(() =>
  [...CORE, ...moduleAiTasks.value].sort(
    (a, b) => AI_TASKS.indexOf(a.task) - AI_TASKS.indexOf(b.task),
  ),
);

/** Fournisseur et modèle dans une seule valeur ; aucun fournisseur ne s'appelle ainsi */
const OTHER = 'other';
const keyOf = ({ provider, model }: ModelChoice) => `${provider}|${model}`;

function hintOf(entry: ModelCatalogEntry, task: AiTask): string {
  if (entry.provider === 'openai' && !props.models.openaiConfigured) return tr('Il manque sa clé');
  const advised = props.models.suggested[entry.provider][task] === entry.model;
  return advised ? tr('Conseillé ici. {price}', { price: priceHint(entry) }) : priceHint(entry);
}

function optionsOf(task: AiTask) {
  const current = props.models.values[task];
  const known = props.models.catalog.map((entry) => ({
    value: keyOf(entry),
    label: trServer(entry.label),
    hint: hintOf(entry, task),
    disabled: entry.provider === 'openai' && !props.models.openaiConfigured,
  }));
  const listed = known.some(({ value }) => value === keyOf(current));
  return [
    ...(listed ? [] : [{ value: keyOf(current), label: current.model, hint: tr('Prix inconnu') }]),
    ...known,
    { value: OTHER, label: tr('Un autre modèle…') },
  ];
}

const typing = ref<AiTask | null>(null);

function pick(task: AiTask, value: string): void {
  if (value === OTHER) {
    typing.value = task;
    return;
  }
  const provider = AI_PROVIDERS.find((name) => value.startsWith(`${name}|`))!;
  emit('pick', task, { provider, model: value.slice(provider.length + 1) });
}

async function saveTyped(choice: ModelChoice): Promise<void> {
  await props.save(typing.value!, choice);
  typing.value = null;
}
</script>

<template>
  <section>
    <h2 class="section-title">{{ tr('Quel modèle fait quoi') }}</h2>
    <p v-if="!models.openaiConfigured" class="muted">
      {{ tr('Pour choisir aussi un modèle d’OpenAI,') }}
      <RouterLink to="#keys">{{ tr('ajoute sa clé') }}</RouterLink>.
    </p>
    <ul class="cells">
      <li v-for="{ task, label, hint } in rows" :key="task" class="cell">
        <div class="label">
          {{ label }}
          <small>{{ hint }}</small>
        </div>
        <span class="model">
          <UiSelect
            :model-value="keyOf(models.values[task])"
            :options="optionsOf(task)"
            :aria-label="label"
            align="end"
            @change="pick(task, $event)"
          />
        </span>
      </li>
    </ul>

    <OtherModelDialog
      v-if="typing"
      :openai="models.openaiConfigured"
      :submit="saveTyped"
      @close="typing = null"
    />
  </section>
</template>

<style scoped>
.muted {
  margin: calc(-1 * var(--s1)) 0 var(--s3);
}

.model {
  flex: none;
  width: 250px;
}

@media (max-width: 860px) {
  .cell {
    flex-wrap: wrap;
    gap: var(--s2) var(--s4);
    padding-block: var(--s4);
  }

  .cell > .label {
    flex-basis: 100%;
  }

  .model {
    width: 100%;
  }
}
</style>
