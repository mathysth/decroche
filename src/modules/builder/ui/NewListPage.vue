<script setup lang="ts">
/** A list to fill in, with no AI or code: its name, its fields, and the module is written */
import { computed, nextTick, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Icon, SectionPage, Spinner, UiSelect } from '../../../sdk/components';
import { api, tr, useAction } from '../../../sdk/ui';

import type { AppDraft } from '../shared/app';
import { FIELD_TYPES, simpleList, type FieldType, type ListField } from '../shared/simple-list';
import { API, editPageOf, NEW_PAGE } from './apps';

const LABELS: Record<FieldType, string> = {
  text: tr('Short text'),
  long_text: tr('Long text'),
  number: tr('Number'),
  amount: tr('Amount'),
  date: tr('Date'),
  boolean: tr('Yes or no'),
  choice: tr('Choice from a list'),
  link: tr('Link'),
  email: tr('Email'),
  phone: tr('Phone'),
  client: tr('One of your clients'),
  person: tr('Someone on the team'),
};
const MAX = 40;

interface Line {
  key: number;
  label: string;
  type: FieldType;
  options: string;
}
let last = 0;
const line = (label = '', type: FieldType = 'text', options = ''): Line => ({
  key: (last += 1),
  label,
  type,
  options,
});
const name = ref('');
const lines = ref<Line[]>([
  line(tr('Name')),
  line(tr('Step'), 'choice', tr('To do, In progress, Done')),
  line(tr('Client'), 'client'),
]);
/** Each line follows at most one client */
const typesOf = (own: Line) =>
  FIELD_TYPES.filter(
    (type) =>
      type !== 'client' || !lines.value.some((other) => other !== own && other.type === type),
  ).map((value) => ({ value, label: LABELS[value] }));

const list = ref<HTMLElement | null>(null);
async function add(): Promise<void> {
  lines.value.push(line());
  await nextTick();
  list.value?.querySelector<HTMLInputElement>('li:last-child input')?.focus();
}
const optionsOf = ({ options }: Line) => [
  ...new Set(
    options
      .split(',')
      .map((option) => option.trim().slice(0, 60))
      .filter(Boolean),
  ),
];
const fields = computed<ListField[]>(() =>
  lines.value.map((own) => ({
    label: own.label.trim(),
    type: own.type,
    ...(own.type === 'choice' ? { options: optionsOf(own) } : {}),
  })),
);
const ready = computed(
  () =>
    !!name.value.trim() &&
    fields.value.length > 0 &&
    fields.value.every(({ label, options }) => label && (!options || options.length)),
);

const router = useRouter();
const { busy, run } = useAction();
async function create(): Promise<void> {
  if (!ready.value) return;
  const called = name.value.trim();
  const draft = await run('create', () =>
    api.post<AppDraft>(`${API}/apps`, {
      name: called,
      files: simpleList(tr, called, fields.value),
    }),
  );
  if (draft) await router.push(editPageOf(draft.id));
}
</script>

<template>
  <SectionPage
    :title="tr('A list to fill in')"
    :text="tr('Say what you want to keep track of. You see it before you put it online.')"
    :back="{ to: NEW_PAGE, label: tr('Create a module') }"
  >
    <form @submit.prevent="create">
      <label class="field name">
        <span class="label">{{ tr('Name') }}</span>
        <input v-model="name" maxlength="60" :placeholder="tr('Equipment on loan')" />
      </label>

      <h2 class="section-title">{{ tr('What you keep track of') }}</h2>
      <ul ref="list" class="list-plain">
        <li v-for="(own, at) in lines" :key="own.key">
          <input
            v-model="own.label"
            maxlength="60"
            :aria-label="tr('Field name')"
            :placeholder="tr('Field name')"
          />
          <UiSelect v-model="own.type" :options="typesOf(own)" :aria-label="tr('Field type')" />
          <button
            type="button"
            class="btn ghost icon"
            :disabled="lines.length === 1"
            :aria-label="tr('Remove {name}', { name: own.label || tr('this field') })"
            @click="lines.splice(at, 1)"
          >
            <Icon name="trash" :size="17" />
          </button>
          <input
            v-if="own.type === 'choice'"
            v-model="own.options"
            class="options"
            maxlength="600"
            :aria-label="tr('The choices, separated by commas')"
            :placeholder="tr('The choices, separated by commas')"
          />
        </li>
      </ul>
      <button v-if="lines.length < MAX" type="button" class="btn" @click="add">
        <Icon name="plus" :size="17" />{{ tr('Add a field') }}
      </button>

      <div class="end">
        <button type="submit" class="btn primary" :disabled="!ready || !!busy">
          <Spinner v-if="busy" :size="16" />{{ tr('Create') }}
        </button>
      </div>
    </form>
  </SectionPage>
</template>

<style scoped>
form {
  max-width: 640px;
}

.name {
  margin-bottom: var(--s6);
}

ul {
  display: grid;
  gap: var(--s3);
  margin-bottom: var(--s4);
}

li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: var(--s2);
  align-items: center;
}

.options {
  grid-column: 1 / 3;
}

.end {
  margin-top: var(--s6);
}
</style>
