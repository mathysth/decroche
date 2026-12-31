<script setup lang="ts">
/** Une consigne : on la coupe, on la corrige sur place, et on voit les lieux écartés d'où elle vient */
import { computed, nextTick, ref } from 'vue';

import { type MenuItem, UiMenu, UiSwitch } from '../../../../../sdk/components';
import { formatDate, plural, quoted, tr } from '../../../../../sdk/ui';

import type { LearnedRule, RejectFeedback } from '../../../shared/types';
import { placeLink, whyRejected } from './rejection';

const props = defineProps<{
  rule: LearnedRule;
  /** Lieux encore dans l'historique : les plus anciens n'y sont plus */
  sources: RejectFeedback[];
  rename: (text: string) => Promise<boolean>;
}>();
const emit = defineEmits<{ toggle: [enabled: boolean]; remove: [] }>();

const ACTIONS: MenuItem[] = [
  { key: 'edit', label: tr('Corriger le texte'), icon: 'edit' },
  { key: 'remove', label: tr('Supprimer'), icon: 'trash', danger: true },
];

const origin = computed(() => {
  const { feedbackIds, origin: from, createdAt } = props.rule;
  const date = formatDate(createdAt);
  if (!feedbackIds.length)
    return from === 'manual'
      ? tr('Écrite à la main le {date}', { date })
      : tr('Proposée par l’IA le {date}', { date });
  return tr('Vient de {places}', {
    places: plural(feedbackIds.length, 'lieu écarté', 'lieux écartés'),
  });
});
const unfolded = ref(false);
const row = ref<HTMLElement | null>(null);
const field = ref<HTMLTextAreaElement | null>(null);
const draft = ref<string | null>(null);
const saving = ref(false);

async function edit(): Promise<void> {
  draft.value = props.rule.text;
  await nextTick();
  field.value?.focus();
}

/** Le champ disparaît : le clavier reprend là où on l'avait ouvert */
async function close(): Promise<void> {
  draft.value = null;
  await nextTick();
  row.value?.querySelector<HTMLElement>('[aria-haspopup]')?.focus();
}

async function commit(): Promise<void> {
  const text = draft.value?.trim();
  if (!text || saving.value) return;
  saving.value = true;
  if (text === props.rule.text || (await props.rename(text))) void close();
  saving.value = false;
}
</script>

<template>
  <li ref="row" class="cell">
    <form v-if="draft !== null" class="edit" @submit.prevent="commit" @keydown.esc.stop="close">
      <textarea
        ref="field"
        v-model="draft"
        rows="2"
        maxlength="300"
        :aria-label="tr('Consigne')"
        @keydown.enter.prevent="commit"
      ></textarea>
      <div class="row">
        <button type="submit" class="btn" :disabled="saving || !draft.trim()">
          {{ tr('Enregistrer') }}
        </button>
        <button type="button" class="btn ghost" @click="close">{{ tr('Annuler') }}</button>
      </div>
    </form>

    <template v-else>
      <div class="label">
        <span class="text" :class="{ muted: !rule.enabled }">{{ rule.text }}</span>
        <button
          v-if="rule.feedbackIds.length"
          type="button"
          class="link small origin"
          :aria-expanded="unfolded"
          @click="unfolded = !unfolded"
        >
          {{ origin }}
        </button>
        <small v-else>{{ origin }}</small>
        <ul v-if="unfolded" class="list-plain sources">
          <li v-for="source in sources" :key="source.id">
            <RouterLink v-if="placeLink(source)" :to="placeLink(source)!" class="link">{{
              source.candidate.name
            }}</RouterLink>
            <template v-else>{{ source.candidate.name }}</template>
            <span class="muted">{{ whyRejected(source) }}</span>
          </li>
          <li v-if="sources.length < rule.feedbackIds.length" class="muted">
            {{
              tr('Et {count} plus {count:ancien|anciens}, qu’on ne garde plus.', {
                count: rule.feedbackIds.length - sources.length,
              })
            }}
          </li>
        </ul>
      </div>
      <UiSwitch
        :model-value="rule.enabled"
        :aria-label="tr('Suivre la consigne {text}', { text: quoted(rule.text) })"
        @update:model-value="emit('toggle', $event)"
      />
      <UiMenu
        :items="ACTIONS"
        icon="more"
        button-class="btn ghost icon"
        align="end"
        :aria-label="tr('Autres actions pour {name}', { name: quoted(rule.text) })"
        @select="$event === 'edit' ? edit() : emit('remove')"
      />
    </template>
  </li>
</template>

<style scoped>
.cell {
  gap: var(--s2);
  padding-block: var(--s3);
  padding-right: var(--s2);
}

.text {
  overflow-wrap: anywhere;
}

.origin {
  justify-self: start;
  color: var(--muted);
  font-weight: 400;
}

.sources {
  display: grid;
  gap: var(--s2);
  margin: var(--s3) 0 var(--s1);
  font-weight: 400;
}

.sources span {
  display: block;
  overflow-wrap: anywhere;
}

.edit {
  display: grid;
  flex: 1;
  gap: var(--s2);
  padding-right: var(--s3);
}

textarea {
  field-sizing: content;
}
</style>
