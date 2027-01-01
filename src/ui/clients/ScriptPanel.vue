<script setup lang="ts">
/** Their call script, next to the conversation: what to say, in order, and how to answer objections */
import { computed, onBeforeUnmount } from 'vue';

import { parseCallScript, type CallScriptSectionId } from '../../shared/call-script';
import { quoted, tr } from '../../shared/i18n';
import type { LeadDetail } from '../../shared/types';
import { api } from '../api';
import Icon from '../components/Icon.vue';
import { useLead } from '../components/panel/context';
import RichTextEditor from '../components/ui/RichTextEditor.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import { confirmAction, copyText } from '../feedback';
import { scripts } from './mail';

const emit = defineEmits<{ close: [] }>();

const ctx = useLead();
const { act, busy } = ctx;
const lead = computed(() => ctx.lead.value as LeadDetail);
const path = computed(() => `/leads/${lead.value.id}`);
const script = computed(() => lead.value.texts.find(({ kind }) => kind === 'call_script') ?? null);
/** Without headings (written by hand, or older): the text as is */
const sections = computed(() => (script.value ? parseCallScript(script.value.body) : null));
const HINTS: Partial<Record<CallScriptSectionId, string>> = {
  opener: tr('3 to 5 seconds, then wait for the answer'),
  discovery: tr('One question, then listen'),
  close: tr('Ask, then stay quiet'),
};

/* ---- Write it ------------------------------------------------------------------------------------------------------- */
const blocked = computed(() => lead.value.blockedBy.length > 0);
const reading = computed(
  () => lead.value.jobState === 'queued' || lead.value.jobState === 'running',
);
const writing = computed(() => busy.value === 'texts');
async function generate(language: 'fr' | 'en' | null = null): Promise<void> {
  if (script.value?.edited) {
    const ok = await confirmAction({
      title: tr('Rewrite the script?'),
      message: tr('The script you edited by hand is replaced.'),
      confirmLabel: tr('Rewrite'),
    });
    if (!ok) return;
  }
  await act('texts', () => api.post<LeadDetail>(`${path.value}/texts/generate`, { language }));
}
function readSite(): void {
  void act('collect', () => api.post<LeadDetail>(`${path.value}/collect`, { mode: 'collect' }));
}

/* ---- Change it ------------------------------------------------------------------------------------------------------ */
/** Kept as long as it isn't saved, even when switching clients */
const draft = computed({
  get: () => scripts.value[lead.value.id] ?? null,
  set: (text) => {
    if (text === null) delete scripts.value[lead.value.id];
    else scripts.value[lead.value.id] = text;
  },
});
onBeforeUnmount(() => {
  if (draft.value === script.value?.body) draft.value = null;
});
async function save(): Promise<void> {
  const body = draft.value?.trim();
  if (!body) return;
  const saved = await act(
    'script',
    () => api.put<LeadDetail>(`${path.value}/texts/call_script`, { subject: null, body }),
    tr('Script saved'),
  );
  if (saved) draft.value = null;
}

const actions = computed<MenuItem[]>(() => [
  { key: 'edit', label: tr('Edit'), icon: 'edit' },
  { key: 'copy', label: tr('Copy the script'), icon: 'copy' },
  ...(lead.value.record && !blocked.value
    ? ([
        { key: 'again', label: tr('Rewrite'), icon: 'refresh', separated: true },
        { key: 'fr', label: tr('Rewrite in French') },
        { key: 'en', label: tr('Rewrite in English') },
      ] satisfies MenuItem[])
    : []),
]);
function pick(key: string): void {
  if (!script.value) return;
  if (key === 'edit') draft.value = script.value.body;
  else if (key === 'copy') void copyText(script.value.body, tr('Script copied'));
  else void generate(key === 'again' ? null : (key as 'fr' | 'en'));
}
</script>

<template>
  <aside class="script" :aria-label="tr('Their call script')">
    <header>
      <h2>{{ tr('What to say') }}</h2>
      <UiMenu
        v-if="script && draft === null"
        :items="actions"
        :aria-label="tr('More actions for the script')"
        :disabled="busy !== null"
        icon="more"
        button-class="btn ghost icon sm"
        align="end"
        @select="pick"
      />
      <button
        type="button"
        class="btn ghost icon sm"
        :aria-label="tr('Close the script')"
        :title="tr('Close the script')"
        @click="emit('close')"
      >
        <Icon name="x" :size="18" />
      </button>
    </header>

    <div v-if="writing" class="body" role="status">
      <p class="text-2">{{ tr('Writing their script from their website…') }}</p>
      <span
        v-for="width in [80, 95, 60, 88, 72]"
        :key="width"
        class="skeleton"
        :style="{ width: `${width}%` }"
      ></span>
    </div>

    <form v-else-if="draft !== null" class="body" @submit.prevent="save">
      <RichTextEditor
        v-model="draft"
        mode="blocks"
        :rows="14"
        :label="tr('Call script')"
        :placeholder="tr('Hi, I’m calling because…')"
      />
      <p class="small muted">{{ tr('One heading per part, one sentence per line.') }}</p>
      <div class="row">
        <button class="btn primary" :disabled="!draft.trim() || busy !== null">
          {{ tr('Save') }}
        </button>
        <button type="button" class="btn ghost" @click="draft = null">{{ tr('Cancel') }}</button>
      </div>
    </form>

    <div v-else-if="script" class="body">
      <p v-if="!sections" class="pre">{{ script.body }}</p>
      <section v-for="section in sections ?? []" :key="section.title">
        <h3>{{ section.title }}</h3>
        <p v-if="section.id && HINTS[section.id]" class="small muted">{{ HINTS[section.id] }}</p>
        <template v-if="section.id === 'opener'">
          <p v-for="line in section.lines" :key="line" class="opener">{{ quoted(line) }}</p>
        </template>
        <ul v-else-if="section.lines.length" class="list-plain">
          <li v-for="line in section.lines" :key="line">{{ line }}</li>
        </ul>
        <details v-for="item in section.objections" :key="item.objection">
          <summary>
            <span>{{ quoted(item.objection) }}</span><Icon name="chevronDown" :size="17" />
          </summary>
          <p v-for="line in item.answer" :key="line">{{ line }}</p>
        </details>
      </section>
      <p class="small muted">
        <RouterLink to="/settings/instructions?prompt=call_script" class="link">{{
          tr('Change how all scripts are written')
        }}</RouterLink>
      </p>
    </div>

    <div v-else class="body">
      <p v-if="blocked" class="text-2">{{ tr('Do not contact: no script.') }}</p>
      <template v-else-if="lead.record">
        <p class="text-2">
          {{ tr('No script yet. I can write it from their website and your conversations.') }}
        </p>
        <div class="row">
          <button type="button" class="btn primary" :disabled="busy !== null" @click="generate()">
            {{ tr('Write their script') }}
          </button>
          <button type="button" class="btn ghost" @click="draft = ''">
            {{ tr('Write it myself') }}
          </button>
        </div>
      </template>
      <p v-else-if="reading" class="text-2" role="status">
        {{ tr('Reading their website, just a moment…') }}
      </p>
      <template v-else>
        <p class="text-2">
          {{ tr('To write a script that talks about them, I need to know them first.') }}
        </p>
        <div class="row">
          <button
            v-if="lead.website"
            type="button"
            class="btn primary"
            :disabled="busy !== null"
            @click="readSite"
          >
            {{ tr('Read their website') }}
          </button>
          <RouterLink :to="`/clients/${lead.id}/record`" class="btn">{{
            tr('Fill in their profile')
          }}</RouterLink>
        </div>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.script {
  display: flex;
  flex: none;
  flex-direction: column;
  width: 340px;
  border-left: 1px solid var(--line);
  background: var(--surface);
}

header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 14px 12px 6px 20px;
}

header h2 {
  flex: 1;
  font-size: var(--fs-18);
}

.body {
  display: grid;
  align-content: start;
  gap: 14px;
  min-height: 0;
  padding: 6px 20px 24px;
  overflow-y: auto;
}

section {
  display: grid;
  gap: 8px;
}

section + section {
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

h3 {
  font-size: var(--fs-15);
  font-weight: 650;
}

.opener {
  font-size: 18px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

.opener + .opener {
  padding-top: 8px;
}

ul {
  display: grid;
  gap: 8px;
}

details {
  border-radius: var(--r);
  background: var(--sunken);
}

summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  font-weight: 550;
  list-style: none;
  cursor: pointer;
}

summary::-webkit-details-marker {
  display: none;
}

summary svg {
  flex: none;
  color: var(--muted);
  transition: transform var(--t-fast) var(--ease);
}

details[open] summary svg {
  transform: rotate(180deg);
}

details p {
  padding: 0 14px 10px;
}

@media (max-width: 1100px) {
  .script {
    position: absolute;
    z-index: 5;
    inset: 0 0 0 auto;
    box-shadow: var(--shadow-panel);
  }
}

@media (max-width: 860px) {
  .script {
    inset: 0;
    width: 100%;
    border: 0;
    box-shadow: none;
  }
}
</style>
