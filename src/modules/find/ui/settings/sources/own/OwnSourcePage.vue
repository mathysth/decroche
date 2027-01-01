<script setup lang="ts">
/** Add or edit an API: the address, a test run, then what we keep from its response */
import { computed, reactive, ref, shallowRef } from 'vue';
import { useRouter } from 'vue-router';

import { LoadState, SectionPage, UiField } from '../../../../../../sdk/components';
import {
  api,
  errorMessage,
  loadEnabledModules,
  toast,
  tr,
  useAction,
  useLoad,
  useUnsaved,
} from '../../../../../../sdk/ui';
import {
  OWN_FIELDS,
  type OwnSource,
  type OwnSourceInput,
  type OwnSourceTest,
  pathText,
} from '../../../../shared/own-sources';
import { blankConfig, FIELD_NAMES, readAnswer } from './own-source';
import RequestFields from './RequestFields.vue';
import SampleAnswer from './SampleAnswer.vue';

/** Absent: a new one */
const props = defineProps<{ source?: string }>();
const ROOT = '/settings/sources';
const OWN = '/modules/find/sources/own';
const router = useRouter();
const { busy, run } = useAction();

const form = reactive({ name: '', config: blankConfig(), key: '' });
const before = shallowRef<OwnSource | null>(null);
const snapshot = () => JSON.stringify(form);
let saved = snapshot();
const { data, error, load } = useLoad(async () => {
  if (props.source) {
    before.value = await api.get<OwnSource>(`${OWN}/${props.source}`);
    Object.assign(form, structuredClone({ name: before.value.name, config: before.value.config }));
    saved = snapshot();
  }
  return true;
});
useUnsaved(() => snapshot() !== saved);

const keptKey = computed(() =>
  before.value?.hasKey && !before.value.keyLost ? before.value.keyHint : null,
);
/** Empty: the previous one */
const typedKey = computed(() => form.key.trim() || undefined);

/* ---- The test run ----------------------------------------------------------------------------------------------------- */
const sample = reactive({ query: '', city: '' });
const testing = ref(false);
const failed = ref('');
const answer = shallowRef<OwnSourceTest | null>(null);
async function test(): Promise<void> {
  if (testing.value) return;
  testing.value = true;
  failed.value = '';
  answer.value = null;
  try {
    const found = await api.post<OwnSourceTest>(`${OWN}/test`, {
      config: form.config,
      key: typedKey.value,
      id: props.source,
      ...sample,
    });
    const reading = readAnswer(found.lists, form.config);
    if (reading) {
      form.config = { ...form.config, ...reading };
      answer.value = found;
    } else failed.value = tr('It answers, but with no records. Try another word or another city.');
  } catch (e) {
    failed.value = errorMessage(e);
  } finally {
    testing.value = false;
  }
}

const kept = computed(() =>
  OWN_FIELDS.flatMap((field) => {
    const path = form.config.mapping[field];
    return path ? [{ field, from: pathText(path) }] : [];
  }),
);
const readable = computed(() => !!form.config.mapping.name);

async function save(): Promise<void> {
  const input: OwnSourceInput = { name: form.name, config: form.config, key: typedKey.value };
  const done = await run('save', () =>
    props.source
      ? api.put<OwnSource>(`${OWN}/${props.source}`, input)
      : api.post<OwnSource>(OWN, input),
  );
  if (!done) return;
  saved = snapshot();
  // Its name is used everywhere we say where a client comes from
  void loadEnabledModules().catch(() => undefined);
  toast(props.source ? tr('Noted') : tr('It will be used in your next search'));
  await router.push(`${ROOT}/${done.id}`);
}
</script>

<template>
  <SectionPage
    :title="source ? tr('Edit {name}', { name: before?.name ?? '' }) : tr('Add an API')"
    :text="
      tr('A service that answers in JSON at an address. Its documentation has everything you need.')
    "
    :back="
      source
        ? { to: `${ROOT}/${source}`, label: before?.name ?? tr('Source') }
        : { to: `${ROOT}/add`, label: tr('Add a source') }
    "
  >
    <LoadState :ready="!!data" :error="error" @retry="load">
      <form @submit.prevent="test">
        <section class="card">
          <UiField :label="tr('Name')">
            <input
              v-model.trim="form.name"
              maxlength="60"
              required
              autocomplete="off"
              :placeholder="tr('Trades directory')"
            />
          </UiField>
          <RequestFields
            v-model:config="form.config"
            v-model:api-key="form.key"
            :kept-key="keptKey"
          />
        </section>
        <section class="card">
          <h2 class="section-title">{{ tr('Test it') }}</h2>
          <div class="fields">
            <UiField :label="tr('Word to look for')">
              <input
                v-model.trim="sample.query"
                maxlength="100"
                required
                autocomplete="off"
                :placeholder="tr('garage')"
              />
            </UiField>
            <UiField :label="tr('City')">
              <input
                v-model.trim="sample.city"
                maxlength="120"
                required
                autocomplete="off"
                :placeholder="tr('London')"
              />
            </UiField>
          </div>
          <button
            type="submit"
            class="btn"
            :class="{ primary: !readable }"
            :disabled="testing || !!busy"
          >
            {{ testing ? tr('Trying…') : answer ? tr('Test again') : tr('Test') }}
          </button>
          <p v-if="failed" class="notice danger" role="alert">{{ failed }}</p>
        </section>
      </form>

      <section v-if="answer" class="answer">
        <h2 class="section-title" role="status">{{ tr('What it answers') }}</h2>
        <SampleAnswer
          :model-value="form.config"
          :lists="answer.lists"
          @update:model-value="form.config = { ...form.config, ...$event }"
        />
      </section>
      <section v-else-if="readable && !testing" class="answer">
        <h2 class="section-title">{{ tr('What we keep from its answer') }}</h2>
        <p class="muted">{{ tr('Run a test to change it.') }}</p>
        <ul class="cells">
          <li v-for="{ field, from } in kept" :key="field" class="cell">
            <span class="label">{{ FIELD_NAMES[field] }}</span>
            <span class="muted from">{{ from }}</span>
          </li>
        </ul>
      </section>

      <div v-if="answer || readable" class="row end">
        <button
          type="button"
          class="btn primary"
          :disabled="!readable || !form.name || !!busy || testing"
          @click="save"
        >
          {{ source ? tr('Save') : tr('Add this source') }}
        </button>
        <span v-if="!readable" class="muted">{{
          tr('I need at least the name: tap the line it’s on.')
        }}</span>
      </div>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.card {
  display: grid;
  gap: var(--s5);
}

form .card > .section-title:first-child {
  margin: 0;
}

.card .btn {
  justify-self: start;
}

.fields {
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
}

.answer {
  margin-top: var(--s8);
}

.answer > .muted {
  margin-bottom: var(--s3);
}

.from {
  overflow-wrap: anywhere;
}

.end {
  margin-top: var(--s6);
}
</style>
