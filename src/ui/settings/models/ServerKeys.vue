<script setup lang="ts">
/** API keys, each provider its own: paste, it is checked then encrypted. A key in place is never read back. */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { tr } from '../../../shared/i18n';
import type { KeyState } from '../../../shared/keys';
import { api, errorMessage } from '../../api';
import Fold from '../../components/Fold.vue';
import Icon from '../../components/Icon.vue';
import { confirmAction, toast } from '../../feedback';
import { moduleKeys, refreshModules } from '../../modules/registry';
import type { ServerKey } from '../../modules/types';
import { refreshSummary } from '../../summary';

const emit = defineEmits<{ changed: [] }>();

const CORE: ServerKey[] = [
  {
    env: 'ANTHROPIC_API_KEY',
    name: tr('Claude, by Anthropic'),
    use: tr('To search, read and write'),
    url: 'https://platform.claude.com/settings/keys',
  },
  {
    env: 'OPENAI_API_KEY',
    name: 'OpenAI',
    use: tr('To choose its models as well'),
    url: 'https://platform.openai.com/api-keys',
  },
];
const states = ref<KeyState[]>([]);
const failed = ref('');
const keys = computed(() =>
  [...CORE, ...moduleKeys.value].flatMap((key) => {
    const state = states.value.find(({ name }) => name === key.env);
    return state ? [{ ...key, ...state, name: key.name }] : [];
  }),
);
onMounted(async () => {
  try {
    states.value = await api.get<KeyState[]>('/keys');
  } catch (error) {
    failed.value = errorMessage(error);
  }
});

const unfolded = ref<string | null>(null);
const focus = (input: unknown) => (input as HTMLInputElement | null)?.focus();
const draft = ref('');
const error = ref('');
const saving = ref(false);
function unfold(env: string): void {
  unfolded.value = unfolded.value === env ? null : env;
  draft.value = error.value = '';
}
function applied(next: KeyState[]): void {
  states.value = next;
  unfolded.value = null;
  draft.value = '';
  void refreshSummary();
  refreshModules();
  emit('changed');
}
async function save(env: string): Promise<void> {
  if (!draft.value.trim() || saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    applied(await api.put<KeyState[]>(`/keys/${env}`, { value: draft.value.trim() }));
    toast(tr('Key saved'), 'ok');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    saving.value = false;
  }
}
async function remove(env: string, name: string): Promise<void> {
  const sure = await confirmAction({
    title: tr('Remove the {name} key?', { name }),
    message: tr('Whatever uses it stops right away. You can paste another one later.'),
    confirmLabel: tr('Remove'),
    danger: true,
  });
  if (!sure) return;
  try {
    applied(await api.delete<KeyState[]>(`/keys/${env}`));
  } catch (e) {
    toast(errorMessage(e), 'danger');
  }
}

/** “Add key”, elsewhere in the app, leads here: it is open on arrival */
const route = useRoute();
const open = ref(false);
watch(
  () => route.fullPath,
  () => (open.value ||= route.hash === '#keys'),
  { immediate: true },
);
</script>

<template>
  <Fold
    id="keys"
    v-model:open="open"
    :title="tr('Your keys')"
    :hint="
      keys.length
        ? tr('{done} of {total} in place', {
            done: keys.filter(({ from }) => from).length,
            total: keys.length,
          })
        : ''
    "
  >
    <p v-if="failed" class="field-error">{{ failed }}</p>
    <ul class="cells">
      <li v-for="{ env, name, use, url, from, hint } in keys" :key="env" class="cell">
        <span class="label">
          {{ name }}
          <small>{{ use }}</small>
        </span>
        <span v-if="from" class="muted here"
          ><Icon name="check" :size="17" />{{
            from === 'server'
              ? tr('Set on the server')
              : hint
                ? tr('In place, ends in {hint}', { hint })
                : tr('In place')
          }}</span
        >
        <button
          type="button"
          class="btn"
          :aria-label="
            from ? tr('Change the {name} key', { name }) : tr('Add the {name} key', { name })
          "
          :aria-expanded="unfolded === env"
          @click="unfold(env)"
        >
          {{ from ? tr('Change') : tr('Add') }}
        </button>
        <form v-if="unfolded === env" class="how stack" @submit.prevent="save(env)">
          <div class="line">
            <input
              v-model="draft"
              :ref="focus"
              type="password"
              autocomplete="off"
              spellcheck="false"
              maxlength="500"
              :aria-label="tr('{name} key', { name })"
              :placeholder="tr('Paste your key here')"
              :disabled="saving"
              @keydown.esc="unfold(env)"
            />
            <button type="submit" class="btn primary" :disabled="saving || !draft.trim()">
              {{ saving ? tr('Checking…') : tr('Save') }}
            </button>
          </div>
          <p v-if="error" class="field-error" role="alert">{{ error }}</p>
          <p class="muted small links">
            <a v-if="url" :href="url" target="_blank" rel="noopener" class="link">{{
              tr('Create a key')
            }}</a>
            <button v-if="from === 'app'" type="button" class="link" @click="remove(env, name)">
              {{ tr('Remove this key') }}
            </button>
          </p>
        </form>
      </li>
    </ul>
    <p class="muted small after">
      {{
        tr(
          'You pay your provider directly, at cost. Your keys are encrypted and never shown again, even to you.',
        )
      }}
    </p>
  </Fold>
</template>

<style scoped>
.cell {
  flex-wrap: wrap;
}

.here {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.how {
  flex-basis: 100%;
  padding-bottom: var(--s2);
}

.line {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

.line input {
  flex: 1 1 220px;
  min-width: 0;
}

.links {
  display: flex;
  gap: var(--s3);
}

.links:empty {
  display: none;
}

.after {
  margin-top: var(--s3);
}
</style>
