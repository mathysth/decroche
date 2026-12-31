<script setup lang="ts">
/** Une entrée : ses champs tels qu'ils se lisent, avec leurs liens, et de quoi la corriger */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { LoadState, SectionPage, UiMenu } from '../../../sdk/components';
import { api, formatDate, setPageTitle, toast, tr, useAction, useLoad } from '../../../sdk/ui';

import { activeFields, TITLE } from '../shared/definition';
import type { Entry } from '../shared/entries';
import EntryDialog from './EntryDialog.vue';
import FieldValue from './FieldValue.vue';
import { API, customModule, pageOf } from './modules';

const props = defineProps<{ module: string; entry: number }>();
const router = useRouter();
const module = computed(() => customModule(props.module));
const path = `${API}/${props.module}/entries/${props.entry}`;
const {
  data: entry,
  error,
  load,
} = useLoad(async () => {
  const read = await api.get<Entry>(path);
  setPageTitle(String(read.values[TITLE]));
  return read;
});
const { busy, run } = useAction();

const fields = computed(() =>
  module.value ? activeFields(module.value).filter(({ id }) => id !== TITLE) : [],
);
const filled = computed(() =>
  fields.value.filter(({ id }) => entry.value?.values[id] !== undefined),
);
const made = computed(() => {
  if (!entry.value) return '';
  const { createdBy, createdAt } = entry.value;
  const date = formatDate(createdAt);
  return createdBy
    ? tr('Ajouté le {date} par {name}', { date, name: createdBy })
    : tr('Ajouté le {date}', { date });
});

const editing = ref(false);
function saved(next: Entry | null): void {
  editing.value = false;
  toast(tr('Enregistré'));
  if (next) entry.value = next;
  else void router.push(pageOf(props.module));
}
async function remove(): Promise<void> {
  if (!(await run('delete', () => api.delete<{ ok: boolean }>(path)))) return;
  toast(tr('Supprimé'), 'ok', undefined, {
    label: tr('Annuler'),
    run: () =>
      void run('restore', async () => {
        await api.post(`${path}/restore`);
        await router.push(`${pageOf(props.module)}/${props.entry}`);
        return true;
      }),
  });
  await router.push(pageOf(props.module));
}
</script>

<template>
  <SectionPage
    :title="String(entry?.values[TITLE] ?? '')"
    :text="made"
    :back="{ to: module ? pageOf(props.module) : '/', label: module?.name ?? tr('Modules') }"
  >
    <template v-if="entry && module" #actions>
      <button type="button" class="btn primary" @click="editing = true">
        {{ tr('Modifier') }}
      </button>
      <UiMenu
        :items="[{ key: 'delete', label: tr('Supprimer'), icon: 'trash', danger: true }]"
        icon="more"
        align="end"
        button-class="btn icon"
        :aria-label="tr('Autres actions')"
        :disabled="!!busy"
        @select="remove"
      />
    </template>

    <LoadState :ready="!!entry" :error="error" @retry="load">
      <dl v-if="entry && filled.length" class="cells">
        <div v-for="field in filled" :key="field.id" class="cell">
          <dt>{{ field.label }}</dt>
          <dd><FieldValue :field="field" :value="entry.values[field.id]" /></dd>
        </div>
      </dl>
      <p v-else-if="entry" class="muted">
        {{ tr('Seul le nom est rempli.') }}
        <button type="button" class="link" @click="editing = true">{{ tr('Compléter') }}</button>
      </p>
    </LoadState>

    <EntryDialog
      v-if="editing && entry && module"
      :module="module"
      :entry="entry"
      @saved="saved"
      @close="editing = false"
    />
  </SectionPage>
</template>

<style scoped>
.cell {
  align-items: baseline;
  min-height: 0;
  padding-block: 14px;
}

dt {
  flex: 0 0 34%;
  color: var(--muted);
  overflow-wrap: anywhere;
}

dd {
  flex: 1;
  min-width: 0;
}

@media (max-width: 600px) {
  .cell {
    flex-direction: column;
    gap: 2px;
    justify-content: center;
    align-items: stretch;
  }

  dt {
    flex: none;
    font-size: var(--fs-14);
  }

  dd {
    flex: none;
  }
}
</style>
