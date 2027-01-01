<script setup lang="ts">
/** Create a module: say what you want, or start from an example that already works */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { AiImages, AiImagesButton, Icon, SectionPage, Spinner } from '../../../sdk/components';
import { api, decodeFile, loadEnabledModules, tr, useAction, useAiImages } from '../../../sdk/ui';

import { LIMITS, type AppDraft, type AppFiles } from '../shared/app';
import { templates } from '../shared/templates';
import {
  aiReady,
  API,
  editPageOf,
  iconOf,
  LIST_PAGE,
  nameFrom,
  NEW_LIST_PAGE,
  pendingRequest,
} from './apps';

const router = useRouter();
const { busy, run } = useAction();
const starts = templates(tr);
const blank = starts.find(({ id }) => id === 'blank')!;

const images = useAiImages();
async function create(name: string, files: AppFiles, ask: string | null = null): Promise<void> {
  const draft = await run('create', () => api.post<AppDraft>(`${API}/apps`, { name, files }));
  if (!draft) return;
  if (ask !== null)
    Object.assign(pendingRequest, { id: draft.id, text: ask, images: images.take() });
  await router.push(editPageOf(draft.id));
}

const wish = ref('');
const ready = computed(
  () => !images.preparing.value && (wish.value.trim().length > 2 || images.list.value.length > 0),
);
const describe = () => {
  if (ready.value) void create(nameFrom(wish.value), blank.files, wish.value.trim());
};

async function receive(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const draft = await run('import', async () => {
    if (file.size > LIMITS.totalBytes * 2) throw new Error(tr('This file is too large.'));
    let content: unknown;
    try {
      content = JSON.parse(decodeFile(await file.arrayBuffer()) ?? '');
    } catch {
      throw new Error(tr('This file is not a Décroche module.'));
    }
    return api.post<AppDraft>(`${API}/apps/import`, content);
  });
  if (!draft) return;
  await loadEnabledModules();
  await router.push(editPageOf(draft.id));
}
</script>

<template>
  <SectionPage
    :title="tr('Create a module')"
    :text="tr('A real page of your app, with your data. Nobody sees it until you publish it.')"
    :back="{ to: LIST_PAGE, label: tr('Modules') }"
  >
    <form
      class="wish"
      @submit.prevent="describe"
      @dragover="images.onDragOver"
      @drop="images.onDrop"
    >
      <label class="field">
        <span class="label">{{ tr('What do you want?') }}</span>
        <textarea
          v-model="wish"
          rows="4"
          :maxlength="LIMITS.request"
          :disabled="!aiReady"
          :placeholder="
            tr(
              'A weekly schedule of my job sites, with who goes where. I want to see the late ones in red.',
            )
          "
          @paste="images.onPaste"
          @keydown.meta.enter="describe"
          @keydown.ctrl.enter="describe"
        ></textarea>
        <span class="hint">
          <template v-if="aiReady">{{
            tr(
              'The AI writes the module in front of you. Then ask for anything you want to change.',
            )
          }}</template>
          <template v-else>
            {{ tr('You need your Claude key to ask the AI.') }}
            <RouterLink to="/settings/models" class="link">{{ tr('Add it') }}</RouterLink>
          </template>
        </span>
      </label>
      <AiImages :images="images.list.value" removable @remove="images.remove($event)" />
      <div class="row">
        <button type="submit" class="btn primary" :disabled="!ready || !!busy">
          <Spinner v-if="busy === 'create'" :size="16" /><Icon
            v-else
            name="sparkles"
            :size="17"
          />{{ tr('Create') }}
        </button>
        <AiImagesButton :images="images" named :disabled="!aiReady" />
      </div>
    </form>

    <h2 class="section-title">{{ tr('Or start from an example') }}</h2>
    <ul class="list-plain starts">
      <li v-for="start in starts" :key="start.id">
        <button type="button" :disabled="!!busy" @click="create(start.name, start.files)">
          <Icon :name="iconOf(start.icon)" :size="22" />
          <span>
            <b>{{ start.name }}</b>
            <span class="muted small">{{ start.about }}</span>
          </span>
        </button>
      </li>
    </ul>

    <div class="others">
      <label class="file">
        <span class="link">{{ tr('Import a module someone sent you') }}</span>
        <input type="file" class="sr-only" accept=".json,application/json" @change="receive" />
      </label>
      <RouterLink :to="NEW_LIST_PAGE" class="link">{{
        tr('Make a simple list, without AI or code')
      }}</RouterLink>
    </div>
  </SectionPage>
</template>

<style scoped>
.wish {
  display: grid;
  justify-items: start;
  gap: var(--s3);
  margin-bottom: var(--s7);
}

.wish .field {
  width: 100%;
}

.starts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  gap: var(--s3);
}

li {
  display: grid;
}

li button {
  display: flex;
  gap: var(--s3);
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: none;
  color: inherit;
  font: inherit;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

li button:hover {
  background: var(--hover);
}

li svg {
  flex: none;
}

li button > span,
li .small {
  display: block;
}

.others {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2) var(--s6);
  align-items: center;
  margin-top: var(--s5);
}

.file {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  cursor: pointer;
}

.file:has(:focus-visible) {
  outline: 2px solid var(--text);
  outline-offset: 2px;
}
</style>
