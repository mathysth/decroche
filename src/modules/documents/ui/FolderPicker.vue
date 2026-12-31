<script setup lang="ts">
/** Choisir un dossier : la racine ou celui d'un client, trouvé par son nom */
import { computed, ref } from 'vue';

import { FormDialog, Icon } from '../../../sdk/components';
import { leadName, leads, simplifyText, tr } from '../../../sdk/ui';
import type { Folder } from './documents';

const props = defineProps<{
  title: string;
  submitLabel: string;
  /** Proposer aussi la racine */
  root?: boolean;
  /** Le dossier où il est déjà */
  except?: number | null;
}>();
const emit = defineEmits<{ pick: [folder: Folder | null]; close: [] }>();

const SHOWN = 60;
const query = ref('');
const clients = computed(() =>
  leads.value
    .map((lead): Folder => ({ id: lead.id, name: leadName(lead) }))
    .filter(({ id }) => id !== props.except)
    .sort((a, b) => a.name.localeCompare(b.name)),
);
const found = computed(() => {
  const words = simplifyText(query.value).split(' ').filter(Boolean);
  const places: { key: string; folder: Folder | null; name: string }[] = clients.value.map(
    (folder) => ({ key: String(folder.id), folder, name: folder.name }),
  );
  if (props.root) places.unshift({ key: 'root', folder: null, name: tr('Documents') });
  // « pén » : « Péniche Alma » avant « Domaine et ses dépendances »
  const starts = (name: string) => words.some((word) => simplifyText(name).startsWith(word));
  return places
    .filter(({ name }) => words.every((word) => simplifyText(name).includes(word)))
    .sort((a, b) => Number(starts(b.name)) - Number(starts(a.name)))
    .slice(0, SHOWN);
});
const picked = ref<string | null>(null);
/** Dès qu'on cherche, le premier trouvé est prêt : Entrée suffit */
const chosen = computed(
  () =>
    found.value.find(({ key }) => key === picked.value) ??
    (query.value.trim() ? found.value[0] : undefined),
);

function submit(): Promise<void> {
  if (chosen.value) {
    emit('pick', chosen.value.folder);
    emit('close');
  }
  return Promise.resolve();
}
</script>

<template>
  <FormDialog
    :title="title"
    :submit-label="submitLabel"
    :disabled="!chosen"
    :submit="submit"
    @close="emit('close')"
  >
    <input
      v-model="query"
      type="search"
      :placeholder="tr('Chercher un client')"
      :aria-label="tr('Chercher un client')"
      @input.stop
    />
    <ul :aria-label="tr('Dossiers')">
      <li v-for="place in found" :key="place.key">
        <button
          type="button"
          :aria-pressed="chosen?.key === place.key"
          @click="picked = place.key"
          @dblclick="submit"
        >
          <Icon name="folder" :size="18" />
          <span class="ellipsis">{{ place.name }}</span>
          <Icon v-if="chosen?.key === place.key" name="check" :size="17" class="check" />
        </button>
      </li>
      <li v-if="!found.length" class="muted none">{{ tr('Aucun client avec ces mots.') }}</li>
    </ul>
  </FormDialog>
</template>

<style scoped>
ul {
  height: min(320px, 45dvh);
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  scrollbar-width: thin;
}

button {
  display: flex;
  align-items: center;
  gap: var(--s3);
  width: 100%;
  min-height: 44px;
  padding: 0 var(--s3);
  border: 0;
  border-radius: var(--r);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

button:hover {
  background: var(--hover);
}

button[aria-pressed='true'] {
  background: var(--sunken);
}

button:focus-visible {
  outline-offset: -2px;
}

button svg:first-child {
  flex: none;
  fill: currentColor;
  color: var(--text-2);
}

.check {
  flex: none;
  margin-left: auto;
}

.none {
  padding: var(--s3);
}
</style>
