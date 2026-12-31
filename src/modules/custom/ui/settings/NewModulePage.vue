<script setup lang="ts">
/** Créer un module : un point de départ, puis son formulaire. Rien n'existe avant « Créer le module ». */
import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { Icon, SectionPage } from '../../../../sdk/components';
import {
  api,
  decodeFile,
  errorMessage,
  loadEnabledModules,
  toast,
  tr,
  useAction,
} from '../../../../sdk/ui';

import { LIMITS, type Definition, type OwnedModule } from '../../shared/definition';
import { aiReady, API, iconOf, pageOf } from '../modules';
import { emptyDefinition, TEMPLATES } from '../templates';
import ModuleForm from './ModuleForm.vue';

const router = useRouter();
const start = ref<Definition | null>(null);
/** D'où vient ce qui est affiché : un fichier ou l'IA se relisent avant de créer */
const from = ref<'file' | 'ai' | null>(null);
const templates = TEMPLATES.map(({ text, make }) => ({ text, make, sample: make() }));

function begin(definition: Definition, source: typeof from.value = null): void {
  from.value = source;
  start.value = definition;
}

/* ---- Un modèle reçu ---- */
const error = ref('');
async function choose(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  error.value = '';
  try {
    if (file.size > LIMITS.file * 2) throw new Error(tr('Ce fichier est trop lourd.'));
    let content: unknown;
    try {
      content = JSON.parse(decodeFile(await file.arrayBuffer()) ?? '');
    } catch {
      throw new Error(tr('Ce fichier n’est pas un modèle de module.'));
    }
    begin(await api.post<Definition>(`${API}/definitions/read-file`, content), 'file');
  } catch (e) {
    error.value = errorMessage(e);
  }
}

/* ---- Décrit à l'IA ---- */
const wish = ref('');
const { busy, run } = useAction();
async function draft(): Promise<void> {
  if (wish.value.trim().length < 3) return;
  const proposed = await run('draft', () =>
    api.post<Definition>(`${API}/definitions/draft`, { text: wish.value.trim() }),
  );
  if (proposed) begin(proposed, 'ai');
}

async function create(definition: Definition): Promise<void> {
  const made = await api.post<OwnedModule>(`${API}/definitions`, definition);
  await loadEnabledModules();
  toast(tr('{name} est prêt', { name: made.name }));
  await router.push(pageOf(made.id));
}
</script>

<template>
  <SectionPage
    v-if="!start"
    :title="tr('Créer un module')"
    :text="tr('Pars d’un modèle, ou de zéro. Tu pourras tout changer, maintenant et plus tard.')"
    :back="{ to: '/settings/modules', label: tr('Modules') }"
  >
    <ul class="list-plain starts">
      <li v-for="template in templates" :key="template.sample.name">
        <button type="button" @click="begin(template.make())">
          <Icon :name="iconOf(template.sample.icon)" :size="22" />
          <span>
            <b>{{ template.sample.name }}</b>
            <span class="muted small">{{ template.text }}</span>
          </span>
        </button>
      </li>
      <li>
        <button type="button" @click="begin(emptyDefinition())">
          <Icon name="plus" :size="22" />
          <span>
            <b>{{ tr('Partir de zéro') }}</b>
            <span class="muted small">{{ tr('Un nom, puis les champs que tu veux.') }}</span>
          </span>
        </button>
      </li>
    </ul>

    <form v-if="aiReady" class="ai" @submit.prevent="draft">
      <label class="field">
        <span class="label">{{ tr('Ou décris ce que tu veux suivre') }}</span>
        <textarea
          v-model="wish"
          rows="3"
          maxlength="2000"
          :placeholder="
            tr('Les visites de mes chantiers : la date, qui y va, et ce qu’il reste à corriger.')
          "
        ></textarea>
        <span class="hint">{{
          tr('L’IA propose un module. Tu le corriges avant de le créer.')
        }}</span>
      </label>
      <button type="submit" class="btn" :disabled="!!busy || wish.trim().length < 3">
        <Icon name="sparkles" :size="17" />{{ busy ? tr('Je prépare…') : tr('Proposer') }}
      </button>
    </form>

    <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
    <label class="file">
      <span class="link">{{ tr('Importer un modèle qu’on t’a envoyé') }}</span>
      <input type="file" class="sr-only" accept=".json,application/json" @change="choose" />
    </label>
  </SectionPage>

  <SectionPage
    v-else
    :title="start.name || tr('Nouveau module')"
    :text="
      from === 'ai'
        ? tr('Voici ce que propose l’IA. Rien n’est créé : corrige ce que tu veux.')
        : from === 'file'
          ? tr('Voici ce que contient ce modèle. Rien n’est créé : corrige ce que tu veux.')
          : undefined
    "
  >
    <template #actions>
      <button type="button" class="btn" @click="start = null">
        {{ tr('Autre point de départ') }}
      </button>
    </template>
    <ModuleForm :start="start" :submit="create" :submit-label="tr('Créer le module')" />
  </SectionPage>
</template>

<style scoped>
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

.ai {
  display: grid;
  justify-items: start;
  gap: var(--s3);
  margin-top: var(--s5);
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

.ai .field {
  width: 100%;
}

.notice {
  margin-top: var(--s4);
}

.file {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin-top: var(--s4);
}

.file:has(:focus-visible) {
  outline: 2px solid var(--text);
  outline-offset: 2px;
}
</style>
