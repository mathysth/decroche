<script setup lang="ts">
/**
 * Pourquoi il a dit non, sous l'appel ou la réponse qui l'a appris : la phrase de l'IA, ses raisons, ses mots
 * exacts. Se corrige à la main ; « Relancer l'IA » refait la phrase (quelques centièmes de centime). Un commercial la
 * lit seulement : la corriger et la page Refus sont réservées à l'admin.
 */
import { computed, nextTick, reactive, ref, watch } from 'vue';

import { Icon, type MenuItem, RichTextView, UiField, UiMenu } from '../../../sdk/components';
import { confirmAction, isAdmin, quoted, tr, trServer } from '../../../sdk/ui';

import {
  REFUSAL_QUOTE_MAX,
  REFUSAL_SUMMARY_MAX,
  type RefusalReason,
  type RefusalTheme,
} from '../shared/refusals';
import { selectableThemes } from './lead-refusals';

const props = defineProps<{
  reason: RefusalReason;
  themes: readonly RefusalTheme[];
  busy: boolean;
  /** Sa note d'origine se lit déjà juste au-dessus */
  noteShownAbove?: boolean;
}>();
const emit = defineEmits<{
  save: [fields: { summary: string | null; quote: string | null; themeIds: number[] }];
  retry: [];
  remove: [];
}>();

const themes = computed(() =>
  props.themes.filter((theme) => props.reason.themeIds.includes(theme.id)),
);
const waiting = computed(
  () => props.reason.aiState === 'pending' || props.reason.aiState === 'running',
);

const editing = ref(false);
const draft = reactive<{ summary: string; quote: string; themeIds: number[] }>({
  summary: '',
  quote: '',
  themeIds: [],
});
const form = ref<HTMLElement | null>(null);
async function edit(): Promise<void> {
  Object.assign(draft, {
    summary: props.reason.summary ?? '',
    quote: props.reason.quote ?? '',
    themeIds: [...props.reason.themeIds],
  });
  editing.value = true;
  await nextTick();
  form.value?.querySelector('input')?.focus();
}
function toggleTheme(id: number): void {
  draft.themeIds = draft.themeIds.includes(id)
    ? draft.themeIds.filter((item) => item !== id)
    : [...draft.themeIds, id];
}
/** Sa dernière modification au moment d'enregistrer, tant que le serveur n'a pas répondu */
let sent = '';
function save(): void {
  sent = props.reason.updatedAt;
  emit('save', {
    summary: draft.summary.trim() || null,
    quote: draft.quote.trim() || null,
    themeIds: draft.themeIds,
  });
}
watch(
  () => props.busy,
  (busy) => {
    if (busy || !sent) return;
    // Pas enregistrée, elle n'a pas bougé : ce qui est écrit reste sous les yeux
    if (props.reason.updatedAt !== sent) editing.value = false;
    sent = '';
  },
);

const actions: MenuItem[] = [
  { key: 'edit', label: tr('Corriger'), icon: 'edit' },
  { key: 'retry', label: tr('Relancer l’IA'), icon: 'refresh' },
  { key: 'remove', label: tr('Supprimer'), icon: 'trash', danger: true, separated: true },
];
async function act(key: string): Promise<void> {
  if (key === 'edit') await edit();
  else if (key === 'retry') {
    const ok =
      !props.reason.editedByHand ||
      (await confirmAction({
        title: tr('Relancer l’IA sur cette raison ?'),
        message: tr(
          'Tu l’as corrigée à la main : la phrase, ses mots et les raisons seront remplacés. Ta note d’origine ne change pas.',
        ),
        confirmLabel: tr('Relancer'),
      }));
    if (ok) emit('retry');
  } else {
    const ok = await confirmAction({
      title: tr('Supprimer cette raison de refus ?'),
      message: tr('Elle ne compte plus dans tes refus. L’appel reste dans la conversation.'),
      confirmLabel: tr('Supprimer'),
      danger: true,
    });
    if (ok) emit('remove');
  }
}
</script>

<template>
  <form v-if="editing" ref="form" class="why on-soft" @submit.prevent="save">
    <UiField :label="tr('Pourquoi il a dit non, en une phrase')">
      <input v-model="draft.summary" type="text" :maxlength="REFUSAL_SUMMARY_MAX" />
    </UiField>
    <UiField :label="tr('Raisons')" group>
      <div class="chips">
        <button
          v-for="theme in selectableThemes(props.themes)"
          :key="theme.id"
          type="button"
          class="chip sm"
          :aria-pressed="draft.themeIds.includes(theme.id)"
          @click="toggleTheme(theme.id)"
        >
          {{ trServer(theme.label) }}
        </button>
      </div>
    </UiField>
    <UiField :label="tr('Ses mots, tels qu’il les a dits')">
      <input v-model="draft.quote" type="text" :maxlength="REFUSAL_QUOTE_MAX" />
    </UiField>
    <div class="row">
      <button type="submit" class="btn primary" :disabled="busy">{{ tr('Enregistrer') }}</button>
      <button type="button" class="btn ghost" @click="editing = false">{{ tr('Annuler') }}</button>
    </div>
  </form>

  <div v-else class="why on-soft" :aria-busy="waiting">
    <RichTextView v-if="!noteShownAbove" :value="reason.originalNote" />
    <p v-if="waiting" class="muted">{{ tr('L’IA résume pourquoi il a dit non…') }}</p>
    <template v-else>
      <div class="head">
        <div v-if="reason.summary">
          <p class="small muted">
            {{ reason.editedByHand ? tr('Reformulation corrigée') : tr('Reformulation IA') }}
          </p>
          <p>{{ reason.summary }}</p>
        </div>
        <UiMenu
          v-if="isAdmin"
          :items="actions"
          :aria-label="tr('Cette raison')"
          align="end"
          @select="act"
        >
          <template #trigger="{ open, toggle }">
            <button
              type="button"
              class="btn ghost icon sm"
              aria-haspopup="menu"
              :aria-expanded="open"
              :aria-label="tr('Cette raison')"
              :disabled="busy"
              @click="toggle"
            >
              <Icon name="more" :size="16" />
            </button>
          </template>
        </UiMenu>
      </div>
      <blockquote v-if="reason.quote">{{ quoted(reason.quote) }}</blockquote>
      <div v-if="themes.length" class="chips">
        <template v-for="theme in themes" :key="theme.id">
          <RouterLink
            v-if="isAdmin"
            :to="{ path: '/sales/refusals', query: { theme: theme.id } }"
            class="tag"
            :title="
              theme.status === 'pending'
                ? tr('Proposée par l’IA, à garder dans tes refus')
                : undefined
            "
            >{{ trServer(theme.label) }}</RouterLink
          >
          <span v-else class="tag">{{ trServer(theme.label) }}</span>
        </template>
      </div>
      <p v-if="reason.aiState === 'error'" class="small danger-text">
        {{
          tr('L’IA n’a pas pu la résumer : {error}', {
            error: trServer(reason.aiError) ?? tr('erreur inconnue'),
          })
        }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.why {
  display: grid;
  gap: var(--s2);
  padding: var(--s3) var(--s4);
  border-radius: var(--r-lg);
  background: var(--sunken);
  text-align: left;
  overflow-wrap: anywhere;
}

form.why {
  gap: 14px;
  padding: 16px 18px 18px;
}

.head {
  display: flex;
  align-items: flex-start;
  gap: var(--s2);
}

.head p {
  flex: 1;
  min-width: 0;
  padding: 5px 0;
  font-weight: 550;
}

.head .btn {
  margin-right: -8px;
}

blockquote {
  margin: 0;
  color: var(--text-2);
}

a.tag:hover {
  color: var(--text);
}
</style>
