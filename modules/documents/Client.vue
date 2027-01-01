<script setup>
/** A client's documents: what we sent them, to find again outside their emails */
import { ref } from 'vue';
import { t, useClient } from 'decroche';

import DropArea from './parts/DropArea.vue';
import FileList from './parts/FileList.vue';
import ListBar from './parts/ListBar.vue';
import { useDocuments } from './store.js';

const client = useClient();
const store = useDocuments(client.value.id);
const { files, error, reload, busy, sending } = store;
const area = ref(null);
</script>

<template>
  <DropArea ref="area" :folder="client" :store="store">
    <Page :title="t('Their documents')" :text="client.name">
      <template v-if="files?.length" #actions>
        <button type="button" class="btn primary" :disabled="busy" @click="area.pick()">
          {{ t('Add a document') }}
        </button>
      </template>

      <p v-if="sending" class="notice" role="status">
        <span class="ellipsis">{{ t('Adding {name}…', { name: sending }) }}</span>
      </p>
      <Empty v-if="error && !files" :title="t('Documents won’t open')" :text="error">
        <button type="button" class="btn" @click="reload">{{ t('Try again') }}</button>
      </Empty>
      <Spinner v-else-if="!files" />
      <template v-else-if="files.length">
        <ListBar>
          <p class="muted">
            {{ t('{count} {count:file|files}', { count: files.length }) }}
          </p>
        </ListBar>
        <FileList :files="files" :store="store" />
      </template>
      <Empty
        v-else
        :title="t('No documents yet')"
        :text="
          t(
            'Drop the flyers, proposals or plans you send them here, to find them without digging through your emails.',
          )
        "
      >
        <button type="button" class="btn primary" :disabled="busy" @click="area.pick()">
          {{ t('Add a document') }}
        </button>
      </Empty>
    </Page>
  </DropArea>
</template>
