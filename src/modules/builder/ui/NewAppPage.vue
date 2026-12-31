<script setup lang="ts">
/** Créer un module : on dit ce qu'on veut, ou on part d'un exemple qui marche déjà */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Icon, SectionPage, Spinner } from '../../../sdk/components';
import { api, decodeFile, isModuleOn, loadEnabledModules, tr, useAction } from '../../../sdk/ui';

import { LIMITS, type AppDraft, type AppFiles } from '../shared/app';
import { templates } from '../shared/templates';
import { aiReady, API, editPageOf, iconOf, LIST_PAGE, nameFrom, pendingRequest } from './apps';

const router = useRouter();
const { busy, run } = useAction();
const starts = templates(tr);
const blank = starts.find(({ id }) => id === 'blank')!;

async function create(name: string, files: AppFiles, ask = ''): Promise<void> {
  const draft = await run('create', () => api.post<AppDraft>(`${API}/apps`, { name, files }));
  if (!draft) return;
  if (ask) Object.assign(pendingRequest, { id: draft.id, text: ask });
  await router.push(editPageOf(draft.id));
}

const wish = ref('');
const ready = computed(() => wish.value.trim().length > 2);
const describe = () => {
  if (ready.value) void create(nameFrom(wish.value), blank.files, wish.value.trim());
};

async function receive(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const draft = await run('import', async () => {
    if (file.size > LIMITS.totalBytes * 2) throw new Error(tr('Ce fichier est trop lourd.'));
    let content: unknown;
    try {
      content = JSON.parse(decodeFile(await file.arrayBuffer()) ?? '');
    } catch {
      throw new Error(tr('Ce fichier n’est pas un module de Décroche.'));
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
    :title="tr('Créer un module')"
    :text="
      tr(
        'Une vraie page de ton application, avec tes données. Personne ne la voit avant que tu la mettes en ligne.',
      )
    "
    :back="{ to: LIST_PAGE, label: tr('Modules') }"
  >
    <form class="wish" @submit.prevent="describe">
      <label class="field">
        <span class="label">{{ tr('Qu’est-ce que tu veux ?') }}</span>
        <textarea
          v-model="wish"
          rows="4"
          :maxlength="LIMITS.request"
          :disabled="!aiReady"
          :placeholder="
            tr(
              'Un planning de mes chantiers, par semaine, avec qui y va. Je veux voir en rouge ceux qui sont en retard.',
            )
          "
          @keydown.meta.enter="describe"
          @keydown.ctrl.enter="describe"
        ></textarea>
        <span class="hint">
          <template v-if="aiReady">{{
            tr(
              'L’IA écrit le module sous tes yeux. Tu demandes ensuite tout ce que tu veux changer.',
            )
          }}</template>
          <template v-else>
            {{ tr('Il faut ta clé de Claude pour demander à l’IA.') }}
            <RouterLink to="/settings/models" class="link">{{ tr('L’ajouter') }}</RouterLink>
          </template>
        </span>
      </label>
      <button type="submit" class="btn primary" :disabled="!ready || !!busy">
        <Spinner v-if="busy === 'create'" :size="16" /><Icon v-else name="sparkles" :size="17" />{{
          tr('Créer')
        }}
      </button>
    </form>

    <h2 class="section-title">{{ tr('Ou pars d’un exemple') }}</h2>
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
        <span class="link">{{ tr('Importer un module qu’on t’a envoyé') }}</span>
        <input type="file" class="sr-only" accept=".json,application/json" @change="receive" />
      </label>
      <RouterLink v-if="isModuleOn('custom')" to="/custom/new" class="link">{{
        tr('Faire une simple liste, sans IA ni code')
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
