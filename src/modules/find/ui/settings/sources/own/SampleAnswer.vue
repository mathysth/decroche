<script setup lang="ts">
/** Une vraie réponse : les premières fiches comme elles seront gardées, puis chaque champ, à toucher pour dire ce que c'est */
import { computed, ref, watch } from 'vue';

import { Icon, type MenuItem, UiField, UiMenu, UiSelect } from '../../../../../../sdk/components';
import { plural, tr } from '../../../../../../sdk/ui';
import {
  type FieldPath,
  type FoundList,
  OWN_FIELDS,
  type OwnField,
  type OwnSourceConfig,
  pathKey,
  pathText,
} from '../../../../shared/own-sources';
import { FIELD_NAMES, meaningsOf, previewOf, sortedFields, toggled } from './own-source';

type Reading = Pick<OwnSourceConfig, 'listPath' | 'mapping'>;
const props = defineProps<{ lists: FoundList[] }>();
const reading = defineModel<Reading>({ required: true });

const list = computed(
  () =>
    props.lists.find(({ path }) => pathKey(path) === pathKey(reading.value.listPath)) ??
    props.lists[0]!,
);
const choices = computed(() =>
  props.lists.map(({ path, count }) => ({
    value: pathKey(path),
    label: pathText(path) || tr('Toute la réponse'),
    hint: plural(count, 'fiche'),
  })),
);
function pick(key: string): void {
  const next = props.lists.find(({ path }) => pathKey(path) === key)!;
  reading.value = { listPath: next.path, mapping: { ...next.mapping } };
}

const ROWS = 3;
const preview = computed(() => previewOf(list.value, reading.value.mapping, ROWS));

/** Une réponse peut avoir quatre-vingts champs : les premiers suffisent presque toujours */
const FEW = 12;
const all = ref(false);
watch(list, () => (all.value = false));
const fields = computed(() => sortedFields(list.value));
const shown = computed(() => (all.value ? fields.value : fields.value.slice(0, FEW)));
const example = (values: readonly (string | null)[]) => values.find((value) => value) ?? null;

const meanings = (path: FieldPath) =>
  meaningsOf(reading.value.mapping, path)
    .map((field) => FIELD_NAMES[field])
    .join(', ');
const items = (path: FieldPath): MenuItem[] =>
  OWN_FIELDS.map((field) => ({
    key: field,
    label: FIELD_NAMES[field],
    on: meaningsOf(reading.value.mapping, path).includes(field),
  }));
const choose = (field: string, path: FieldPath) =>
  (reading.value = {
    listPath: list.value.path,
    mapping: toggled(reading.value.mapping, field as OwnField, path),
  });
</script>

<template>
  <UiField v-if="lists.length > 1" :label="tr('La liste à lire')" group class="list">
    <UiSelect
      :model-value="pathKey(list.path)"
      :options="choices"
      :searchable="false"
      :aria-label="tr('La liste à lire')"
      @change="pick"
    />
  </UiField>

  <div v-if="preview.columns.length" class="tbl-wrap">
    <table class="tbl stack-sm">
      <thead>
        <tr>
          <th v-for="field in preview.columns" :key="field" scope="col">
            {{ FIELD_NAMES[field] }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, at) in preview.rows" :key="at">
          <td
            v-for="(value, column) in row"
            :key="column"
            :data-label="FIELD_NAMES[preview.columns[column]!]"
            :class="{ 'cell-main': preview.columns[column] === 'name', 'cell-hide-sm': !value }"
          >
            <span class="value" :title="value ?? undefined">{{ value ?? '—' }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <h3>{{ tr('Ce que contient une fiche') }}</h3>
  <p class="muted">{{ tr('Touche une ligne pour dire ce que c’est, ou pour l’enlever.') }}</p>
  <ul class="cells">
    <li v-for="{ path, values } in shown" :key="pathKey(path)" class="cell pick">
      <UiMenu
        :items="items(path)"
        align="end"
        :heading="pathText(path)"
        :aria-label="pathText(path)"
        @select="choose($event, path)"
      >
        <template #trigger="{ open, toggle }">
          <button type="button" aria-haspopup="menu" :aria-expanded="open" @click="toggle">
            <span class="label">
              {{ pathText(path) }}
              <small>{{ example(values) ?? tr('Vide dans ces fiches') }}</small>
            </span>
            <strong v-if="meanings(path)">{{ meanings(path) }}</strong>
            <span v-else class="muted">{{ tr('Choisir') }}</span>
            <Icon name="chevronDown" :size="14" />
          </button>
        </template>
      </UiMenu>
    </li>
  </ul>
  <button v-if="fields.length > shown.length" type="button" class="link small" @click="all = true">
    {{ plural(fields.length - shown.length, 'autre champ', 'autres champs') }}
  </button>
</template>

<style scoped>
.list {
  max-width: 320px;
  margin-bottom: var(--s4);
}

.value {
  display: block;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

h3 {
  margin-top: var(--s6);
  font-size: var(--fs-15);
  font-weight: 600;
}

h3 + p {
  margin: 2px 0 var(--s3);
}

.pick {
  padding: 0;
}

.pick :deep(.ui-menu-trigger) {
  display: block;
  width: 100%;
}

.pick button {
  display: flex;
  align-items: center;
  gap: var(--s3);
  width: 100%;
  min-height: 58px;
  padding: 10px var(--s5);
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.pick button:hover {
  background: var(--raised);
}

/* Le bloc coupe ce qui dépasse */
.pick button:focus-visible {
  outline-offset: -3px;
}

.pick .label {
  display: grid;
  flex: 1;
  min-width: 0;
  font-weight: 500;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.pick small {
  overflow: hidden;
  color: var(--muted);
  font-size: var(--fs-14);
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pick strong {
  max-width: 45%;
  font-weight: 600;
  text-align: right;
}

.pick svg {
  flex: none;
  color: var(--muted);
}

.link {
  margin-top: var(--s3);
}
</style>
