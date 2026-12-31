<script setup lang="ts">
/**
 * Le plan, corrigé sur place : ce qu'il cherche, où, combien, et ce qui compte. Tout s'enregistre en écrivant ;
 * un seul bouton, lancer.
 */
import { computed, onBeforeUnmount, ref, toRaw, watch } from 'vue';

import { UiField, UiSelect } from '../../../../sdk/components';
import {
  api,
  errorMessage,
  EVERY_KIND,
  formatMoney,
  kindsLabel,
  leadKinds,
  toast,
  tr,
} from '../../../../sdk/ui';

import { type DiscoveryPlan, type DiscoverySearchDetail } from '../../shared/types';
import { inside, shortCriterion } from '../triage/verdict';
import CriteriaList from './CriteriaList.vue';
import { cleanPlan, MAX_TARGET } from './plan';
import PlanSettings from './PlanSettings.vue';

const props = defineProps<{
  search: DiscoverySearchDetail;
  /** Il cherche : le plan ne change plus */
  active: boolean;
  /** Une action est déjà en route */
  busy: boolean;
  /** Une fonction et non un événement : la réponse peut arriver alors que le plan vient d'être refermé */
  update: (search: DiscoverySearchDetail) => void;
}>();
const emit = defineEmits<{ launch: [] }>();

const plan = ref<DiscoveryPlan>(props.search.plan);
const target = ref(props.search.targetCount);
const more = ref(false);

/* ---- Enregistré peu après la dernière touche ------------------------------------------------------------------------- */
const snapshot = () => JSON.stringify([plan.value, target.value]);
let saved = '';
function takeServerPlan(): void {
  plan.value = structuredClone(toRaw(props.search.plan));
  target.value = props.search.targetCount;
  saved = snapshot();
}
takeServerPlan();
// Au lancement, le serveur a pu ajouter une demande ou nettoyer une ligne
watch(() => props.active, takeServerPlan);

const cleaned = computed(() => cleanPlan(plan.value));
const counted = computed(() => target.value >= 1 && target.value <= MAX_TARGET);
/** Ce qui manque pour enregistrer et chercher ; vide si tout va bien */
const problem = computed(() => {
  if (!cleaned.value) return tr('Dis-moi au moins une chose qui compte pour toi.');
  return counted.value ? '' : tr('Demande-moi de 1 à {max} lieux.', { max: MAX_TARGET });
});

let timer = 0;
watch(
  [plan, target],
  () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(autosave, 700);
  },
  { deep: true },
);
/** Un enregistrement après l'autre : lancer attend toujours le dernier */
let line = Promise.resolve(true);
const enqueue = () => (line = line.then(send));
async function send(): Promise<boolean> {
  const now = snapshot();
  if (now === saved || props.active) return true;
  if (problem.value) return false;
  saved = now;
  try {
    props.update(
      await api.patch<DiscoverySearchDetail>(`/modules/find/searches/${props.search.id}`, {
        plan: cleaned.value,
        targetCount: Math.round(target.value),
      }),
    );
    return true;
  } catch (e) {
    saved = '';
    toast(errorMessage(e), 'danger');
    return false;
  }
}
/** En écrivant, une ligne vidée pour être réécrite ne mérite pas d'alerte : elle s'affiche déjà sous le plan */
function autosave(): void {
  void enqueue();
}
onBeforeUnmount(autosave);
/** Avant une action sur la recherche ; faux si ce qui est écrit n'a pas pu être enregistré */
async function save(): Promise<boolean> {
  window.clearTimeout(timer);
  const done = await enqueue();
  if (!done && problem.value) toast(problem.value, 'danger');
  return done;
}
defineExpose({ save });

const KINDS = [
  ...leadKinds().map(({ id }) => id),
  ...(leadKinds().length > 1 ? [EVERY_KIND] : []),
].map((value) => ({ value, label: kindsLabel(value) }));
const usual = computed(() =>
  props.search.mandatoryCriteria.map((label) => inside(shortCriterion(label))).join(', '),
);

const price = computed(() => {
  const { lowUsd, highUsd, capUsd } = props.search.estimate;
  const values = { low: formatMoney(lowUsd), high: formatMoney(highUsd), cap: formatMoney(capUsd) };
  if (lowUsd > capUsd)
    return tr('Il me faudrait au moins {low}. Avec {cap}, je risque de m’arrêter avant.', values);
  return highUsd > capUsd
    ? tr('Au moins {low}. Je m’arrête à {cap}, peut-être avant d’avoir tout trouvé.', values)
    : tr('Entre {low} et {high}, et jamais plus de {cap}.', values);
});
</script>

<template>
  <div class="editor">
    <div class="card">
      <p class="lead">
        {{
          search.status === 'draft'
            ? tr('Voilà ce que j’ai compris. Corrige ce qui ne va pas.')
            : active
              ? tr('Voilà le plan. Il ne change plus pendant que je cherche.')
              : tr('Ce que tu changes ici compte pour la suite de la recherche.')
        }}
      </p>
      <div class="main">
        <UiField :label="tr('Quoi')" group>
          <UiSelect
            v-model="plan.entityType"
            :options="KINDS"
            :searchable="false"
            :aria-label="tr('Quoi')"
            :disabled="active"
          />
        </UiField>
        <UiField :label="tr('Où')">
          <input v-model="plan.geography" type="text" maxlength="200" :disabled="active" />
        </UiField>
        <UiField :label="tr('Combien')">
          <input
            v-model.number="target"
            type="number"
            min="1"
            :max="MAX_TARGET"
            :aria-invalid="!counted"
            :disabled="active"
          />
        </UiField>
      </div>
      <UiField :label="tr('Ce qui compte pour toi')" group>
        <CriteriaList v-model="plan.criteria" :disabled="active" />
      </UiField>
      <p class="muted small usual">
        {{ tr('Je vérifie toujours aussi : {list}.', { list: usual }) }}
      </p>
      <div v-if="search.status === 'draft'" class="go">
        <button
          type="button"
          class="btn primary"
          :disabled="!!problem || busy"
          @click="emit('launch')"
        >
          {{ tr('Lancer la recherche') }}
        </button>
        <p class="text-2 small">{{ problem || price }}</p>
      </div>
      <p v-else-if="problem" class="text-2 small">{{ problem }}</p>
    </div>

    <button type="button" class="link small" :aria-expanded="more" @click="more = !more">
      {{ more ? tr('Moins de réglages') : tr('Plus de réglages') }}
    </button>
    <PlanSettings
      v-if="more"
      v-model:plan="plan"
      :search="search"
      :disabled="active"
      :update="update"
    />
  </div>
</template>

<style scoped>
.editor {
  display: grid;
  gap: var(--s4);
  justify-items: start;
}

.editor > :not(.link) {
  justify-self: stretch;
}

.card {
  container-type: inline-size;
  display: grid;
  gap: var(--s5);
}

.lead {
  font-weight: 500;
}

.main {
  display: grid;
  grid-template-columns: minmax(150px, 1fr) minmax(0, 2fr) 104px;
  gap: var(--s4);
}

.usual {
  margin-top: -8px;
}

.go {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s2) var(--s4);
}

@container (max-width: 480px) {
  .main {
    grid-template-columns: minmax(0, 1fr) 104px;
  }

  .main > :nth-child(2) {
    grid-column: 1 / -1;
    order: 3;
  }

  .go .btn {
    width: 100%;
  }
}
</style>
