<script setup lang="ts">
/** Pièces jointes d'un message : on les voit ici, on ne les enregistre que si on veut */
import { ref } from 'vue';

import { FileViewer, Icon } from '../../../sdk/components';
import { formatBytes, kindByName, tr } from '../../../sdk/ui';

import type { MailFile } from '../shared/inbox';

const props = defineProps<{ files: MailFile[]; path: string; folder: 'inbox' | 'sent' }>();
const urlOf = ({ index }: MailFile) => `/api${props.path}/files/${index}?folder=${props.folder}`;
const shown = ref<MailFile | null>(null);
</script>

<template>
  <ul v-if="files.length" class="files list-plain" :aria-label="tr('Pièces jointes')">
    <li v-for="file in files" :key="file.index">
      <button v-if="kindByName(file.name)" type="button" class="file" @click="shown = file">
        <Icon :name="kindByName(file.name) === 'image' ? 'image' : 'file'" :size="18" />
        <span class="ellipsis">{{ file.name }}</span>
        <span class="muted small">{{ formatBytes(file.size) }}</span>
        <b class="small">{{ tr('Voir') }}</b>
      </button>
      <span v-else class="file">
        <Icon name="file" :size="18" />
        <span class="ellipsis">{{ file.name }}</span>
        <span class="muted small">{{ formatBytes(file.size) }}</span>
      </span>
      <a
        class="btn ghost icon"
        :href="urlOf(file)"
        :download="file.name"
        :aria-label="tr('Enregistrer {name}', { name: file.name })"
        :title="tr('Enregistrer')"
      >
        <Icon name="download" :size="18" />
      </a>
    </li>
  </ul>
  <FileViewer v-if="shown" :file="shown" :url="urlOf(shown)" @close="shown = null" />
</template>

<style scoped>
.files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

li {
  display: flex;
  align-items: center;
  max-width: 100%;
  padding-right: 4px;
  border-radius: var(--r);
  background: var(--sunken);
}

.file {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 48px;
  padding: 0 10px 0 14px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
}

button.file {
  cursor: pointer;
}

button.file:hover b {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.file :is(.muted, b, svg),
.btn {
  flex: none;
}
</style>
