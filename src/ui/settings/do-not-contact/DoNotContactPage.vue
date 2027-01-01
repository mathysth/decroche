<script setup lang="ts">
/**
 * Do not contact: one field that searches and adds, then the list. Most entries arrive on their own, from a client's
 * record. Removing asks for confirmation: the date added proves when the person said no.
 */
import { computed, ref, watch } from 'vue';

import type { DncEntry, DncKind } from '../../../shared/types';
import { tr, trServer } from '../../../shared/i18n';
import { api } from '../../api';
import Icon from '../../components/Icon.vue';
import UiField from '../../components/UiField.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import { confirmAction, toast } from '../../feedback';
import { formatDate } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { useAction } from '../shared/action';
import FindOrAdd from '../shared/FindOrAdd.vue';
import { useFirst } from '../shared/first';
import { useLoad } from '../shared/load';
import LoadState from '../shared/LoadState.vue';
import { guessKind, matches, readable } from './kind';

const KINDS: { value: DncKind; label: string }[] = [
  { value: 'email', label: tr('An email address') },
  { value: 'phone', label: tr('A phone number') },
  { value: 'domain', label: tr('A website and all its email addresses') },
  { value: 'siret', label: tr('A company, by its SIRET') },
];
/** What is blocked in addition to the written value */
const REACH: Partial<Record<DncKind, string>> = {
  domain: tr('The whole website, and its email addresses'),
  siret: tr('The whole company'),
};

const { data: entries, error, load } = useLoad(() => api.get<DncEntry[]>('/dnc'));
const { busy, run } = useAction();

const text = ref('');
const reason = ref('');
/** Corrected by hand when the guess was wrong */
const corrected = ref<DncKind | null>(null);
const kind = computed(() => corrected.value ?? guessKind(text.value));
watch(text, (value) => {
  if (!value.trim()) corrected.value = null;
});

/** “Asked on the phone, since Dec 3, 2026” */
function since({ reason, createdAt }: DncEntry): string {
  const date = formatDate(createdAt);
  return reason
    ? tr('{reason}, since {date}', { reason: trServer(reason).replace(/[\s.]+$/, ''), date })
    : tr('Since {date}', { date });
}

const found = computed(() => (entries.value ?? []).filter((entry) => matches(entry, text.value)));
const { shown, more, all } = useFirst(() => found.value, 100);

async function add(): Promise<void> {
  const before = entries.value?.length ?? 0;
  const list = await run('add', () =>
    api.post<DncEntry[]>('/dnc', {
      kind: kind.value,
      value: text.value,
      reason: reason.value.trim() || null,
    }),
  );
  if (!list) return;
  entries.value = list;
  text.value = reason.value = '';
  if (list.length > before) toast(tr('Added'));
  else toast(tr('Already on the list'), 'info');
}

async function remove(entry: DncEntry): Promise<void> {
  const ok = await confirmAction({
    title: tr('Remove {value}?', { value: readable(entry) }),
    message: tr('You’ll be able to write to them again, and find them in a search.'),
    confirmLabel: tr('Remove'),
    danger: true,
  });
  if (!ok) return;
  const list = await run('remove', () => api.delete<DncEntry[]>(`/dnc/${entry.id}`));
  if (!list) return;
  entries.value = list;
  toast(tr('Removed from the list'));
}
</script>

<template>
  <SectionPage
    :title="tr('Do not contact')"
    :text="
      tr(
        'They said no: no emails go out to them, and they won’t come back in your searches or imports.',
      )
    "
  >
    <template #actions>
      <a v-if="entries?.length" class="btn" href="/api/data/export/dnc.csv">
        <Icon name="download" :size="17" />{{ tr('Export') }}
      </a>
    </template>

    <LoadState :ready="!!entries" :error="error" @retry="load">
      <FindOrAdd
        v-model="text"
        :label="tr('Search, or paste an email, a number, a website')"
        :maxlength="300"
        :can-add="!!kind && !busy"
        @add="add"
      >
        <div v-if="kind" class="fields">
          <UiField :label="tr('It’s')" group>
            <UiSelect
              :model-value="kind"
              :options="KINDS"
              :aria-label="tr('It’s')"
              @change="corrected = $event"
            />
          </UiField>
          <UiField :label="tr('Why')">
            <input v-model="reason" maxlength="300" :placeholder="tr('Optional')" />
          </UiField>
        </div>
      </FindOrAdd>

      <ul v-if="shown.length" class="cells">
        <li v-for="entry in shown" :key="entry.id" class="cell">
          <div class="label">
            <span class="value">
              {{ readable(entry) }}
              <span v-if="REACH[entry.kind]" class="muted">{{ REACH[entry.kind] }}</span>
            </span>
            <small>{{ since(entry) }}</small>
          </div>
          <button
            type="button"
            class="btn ghost"
            :aria-label="tr('Remove {value}', { value: readable(entry) })"
            @click="remove(entry)"
          >
            {{ tr('Remove') }}
          </button>
        </li>
      </ul>
      <p v-else class="muted">
        {{
          entries?.length
            ? tr('No one matches these words.')
            : tr(
                'No one yet. When someone asks you to stop, choose “Do not contact” in their conversation: they end up here.',
              )
        }}
      </p>
      <button v-if="more" type="button" class="btn more" @click="all = true">
        {{ tr('Show all ({count})', { count: found.length }) }}
      </button>
    </LoadState>
  </SectionPage>
</template>

<style scoped>
.value {
  overflow-wrap: anywhere;
}

.value .muted {
  margin-left: var(--s2);
  font-weight: 400;
}

.more {
  margin-top: var(--s4);
}
</style>
