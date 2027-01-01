<script setup lang="ts">
/** « Code » : les fichiers du module et celui qu'on écrit. Tout s'enregistre au fil de la frappe, l'aperçu suit. */
import { computed, defineAsyncComponent, ref, watch } from 'vue';

import {
  FormDialog,
  Icon,
  Spinner,
  UiField,
  UiMenu,
  type MenuItem,
} from '../../../../sdk/components';
import { confirmAction, tr } from '../../../../sdk/ui';

import { FILE_TYPES, isFilePath } from '../../shared/app';
import type { Editor } from './editor';

const CodeEditor = defineAsyncComponent({
  loader: () => import('./CodeEditor.vue'),
  loadingComponent: Spinner,
});

const props = defineProps<{ editor: Editor }>();
const { draft, files, dirty, live, change } = props.editor;

const paths = computed(() =>
  Object.keys(files.value).sort(
    (a, b) =>
      Number(b === 'module.json') - Number(a === 'module.json') ||
      Number(a.includes('/')) - Number(b.includes('/')) ||
      a.localeCompare(b),
  ),
);
/** La première page, ce qu'on vient changer le plus souvent */
const first = () =>
  draft.value?.manifest?.pages[0]?.file ??
  draft.value?.manifest?.client?.file ??
  paths.value[0] ??
  '';
const open = ref(first());
/** The file the AI is writing comes forward, unless you went to read another one */
let reading = false;
watch(live, (now, before) => {
  if (!now || !before) reading = false;
});
watch(
  () => live.value?.file?.path,
  (path) => {
    if (path && !reading) open.value = path;
  },
);
function choose(path: string): void {
  open.value = path;
  reading = !!live.value;
}
watch(paths, (all) => {
  if (!all.includes(open.value)) open.value = first();
});

const set = (text: string) => change({ ...files.value, [open.value]: text });

/* ---- Fichiers ---- */
const naming = ref<{ from: string | null; path: string } | null>(null);
const badName = computed(() => {
  const path = naming.value?.path.trim() ?? '';
  if (!path) return '';
  if (path !== naming.value?.from && path in files.value) return tr('Ce fichier existe déjà.');
  return isFilePath(path)
    ? ''
    : tr('Un nom sans espace, qui finit par {types}.', {
        types: FILE_TYPES.map((type) => `.${type}`).join(', '),
      });
});
const START: Record<string, string> = {
  vue: `<script setup>\nimport { Page } from 'decroche';\n<\u002fscript>\n\n<template>\n  <Page title="">\n  </Page>\n</template>\n`,
  json: '{}\n',
};
async function saveName(): Promise<void> {
  const { from, path: typed } = naming.value!;
  const path = typed.trim();
  if (badName.value) throw new Error(badName.value);
  const next = { ...files.value };
  if (from) {
    next[path] = next[from]!;
    if (path !== from) delete next[from];
  } else next[path] = START[path.split('.').at(-1)!] ?? '';
  change(next);
  open.value = path;
  naming.value = null;
}
const actions = computed<MenuItem[]>(() => [
  { key: 'new', label: tr('Nouveau fichier'), icon: 'plus' },
  ...(open.value === 'module.json'
    ? []
    : [
        { key: 'rename', label: tr('Renommer'), icon: 'edit' as const },
        {
          key: 'delete',
          label: tr('Supprimer'),
          icon: 'trash' as const,
          danger: true,
          separated: true,
        },
      ]),
]);
async function act(key: string): Promise<void> {
  if (key === 'new') naming.value = { from: null, path: '' };
  else if (key === 'rename') naming.value = { from: open.value, path: open.value };
  else if (
    await confirmAction({
      title: tr('Supprimer {name} ?', { name: open.value }),
      confirmLabel: tr('Supprimer'),
      danger: true,
    })
  ) {
    const { [open.value]: _gone, ...rest } = files.value;
    change(rest);
  }
}

/* ---- Erreurs ---- */
const errors = computed(() => draft.value?.errors ?? []);
const jump = ref<{ line: number } | null>(null);
function show({ file, line }: { file: string; line: number | null }): void {
  if (file in files.value) open.value = file;
  jump.value = { line: line ?? 1 };
}
</script>

<template>
  <div class="code-side">
    <div class="files">
      <nav :aria-label="tr('Fichiers')">
        <button
          v-for="path in paths"
          :key="path"
          type="button"
          :aria-current="path === open"
          :class="{ bad: errors.some(({ file }) => file === path) }"
          @click="choose(path)"
        >
          {{ path }}
        </button>
      </nav>
      <UiMenu
        :items="actions"
        icon="more"
        button-class="btn ghost icon sm"
        align="end"
        :disabled="!!live"
        :aria-label="tr('Fichiers')"
        @select="act"
      />
    </div>
    <CodeEditor
      v-if="open in files"
      :path="open"
      :model-value="files[open]!"
      :readonly="!!live"
      :jump="jump"
      :follow="live?.file?.path === open ? live.file.at : null"
      @update:model-value="set"
    />
    <div class="state small" role="status">
      <ul v-if="errors.length" class="list-plain">
        <li v-for="(error, index) in errors" :key="index">
          <button type="button" class="link danger-text" @click="show(error)">
            {{
              error.line
                ? tr('{file}, ligne {line}', { file: error.file, line: error.line })
                : error.file
            }}
          </button>
          {{ error.message }}
        </li>
      </ul>
      <span v-else class="muted">
        <template v-if="live">{{ tr('L’IA écrit, tu pourras corriger après.') }}</template>
        <template v-else-if="dirty">{{ tr('Enregistrement…') }}</template>
        <template v-else><Icon name="check" :size="15" />{{ tr('Enregistré') }}</template>
      </span>
    </div>

    <FormDialog
      v-if="naming"
      :title="naming.from ? tr('Renommer le fichier') : tr('Nouveau fichier')"
      :submit-label="naming.from ? tr('Renommer') : tr('Créer')"
      :disabled="!naming.path.trim() || !!badName"
      :submit="saveName"
      @close="naming = null"
    >
      <UiField :label="tr('Nom')" :hint="badName || tr('Par exemple pages/Stats.vue')">
        <input v-model="naming.path" spellcheck="false" autocapitalize="off" />
      </UiField>
    </FormDialog>
  </div>
</template>

<style scoped>
.code-side {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.files {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 6px var(--s3);
  border-bottom: 1px solid var(--line);
}

nav {
  display: flex;
  flex: 1;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

nav button {
  flex: none;
  min-height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-14);
  cursor: pointer;
}

nav button:hover {
  color: var(--text);
}

nav button[aria-current='true'] {
  background: var(--sunken);
  color: var(--text);
}

nav button.bad {
  color: var(--danger-strong);
}

.state {
  flex: none;
  max-height: 140px;
  padding: 8px var(--s4);
  border-top: 1px solid var(--line);
  overflow-y: auto;
}

.state .muted {
  display: flex;
  align-items: center;
  gap: 5px;
}

.state li + li {
  margin-top: 4px;
}
</style>
