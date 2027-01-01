<script setup lang="ts">
/**
 * The plan, edited in place: what it's looking for, where, how many, and what matters. Everything saves as you type; a
 * single button, launch.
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
  /** It's searching: the plan no longer changes */
  active: boolean;
  /** An action is already under way */
  busy: boolean;
  /** A function and not an event: the response can arrive when the plan has just been closed */
  update: (search: DiscoverySearchDetail) => void;
}>();
const emit = defineEmits<{ launch: [] }>();

const plan = ref<DiscoveryPlan>(props.search.plan);
const target = ref(props.search.targetCount);
const more = ref(false);

/* ---- Saved shortly after the last keystroke -------------------------------------------------------------------------- */
const snapshot = () => JSON.stringify([plan.value, target.value]);
let saved = '';
function takeServerPlan(): void {
  plan.value = structuredClone(toRaw(props.search.plan));
  target.value = props.search.targetCount;
  saved = snapshot();
}
takeServerPlan();
// At launch, the server may have added a request or cleaned up a line
watch(() => props.active, takeServerPlan);

const cleaned = computed(() => cleanPlan(plan.value));
const counted = computed(() => target.value >= 1 && target.value <= MAX_TARGET);
/** What is missing to save and search; empty if all is well */
const problem = computed(() => {
  if (!cleaned.value) return tr('Tell me at least one thing that matters to you.');
  return counted.value ? '' : tr('Ask me for 1 to {max} places.', { max: MAX_TARGET });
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
/** One save after another: launching always waits for the last one */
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
/** While typing, a line cleared to be rewritten doesn't deserve an alert: it already shows below the plan */
function autosave(): void {
  void enqueue();
}
onBeforeUnmount(autosave);
/** Before an action on the search; false if what is written couldn't be saved */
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
    return tr('I’d need at least {low}. With {cap}, I may stop before the end.', values);
  return highUsd > capUsd
    ? tr('At least {low}. I stop at {cap}, maybe before I’ve found them all.', values)
    : tr('Between {low} and {high}, and never more than {cap}.', values);
});
</script>

<template>
  <div class="editor">
    <div class="card">
      <p class="lead">
        {{
          search.status === 'draft'
            ? tr('Here’s what I understood. Fix anything that’s off.')
            : active
              ? tr('Here’s the plan. It can’t change while I’m looking.')
              : tr('What you change here counts for the rest of the search.')
        }}
      </p>
      <div class="main">
        <UiField :label="tr('What')" group>
          <UiSelect
            v-model="plan.entityType"
            :options="KINDS"
            :searchable="false"
            :aria-label="tr('What')"
            :disabled="active"
          />
        </UiField>
        <UiField :label="tr('Where')">
          <input v-model="plan.geography" type="text" maxlength="200" :disabled="active" />
        </UiField>
        <UiField :label="tr('How many')">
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
      <UiField :label="tr('What matters to you')" group>
        <CriteriaList v-model="plan.criteria" :disabled="active" />
      </UiField>
      <p class="muted small usual">
        {{ tr('I always check these too: {list}.', { list: usual }) }}
      </p>
      <div v-if="search.status === 'draft'" class="go">
        <button
          type="button"
          class="btn primary"
          :disabled="!!problem || busy"
          @click="emit('launch')"
        >
          {{ tr('Start the search') }}
        </button>
        <p class="text-2 small">{{ problem || price }}</p>
      </div>
      <p v-else-if="problem" class="text-2 small">{{ problem }}</p>
    </div>

    <button type="button" class="link small" :aria-expanded="more" @click="more = !more">
      {{ more ? tr('Fewer settings') : tr('More settings') }}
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
