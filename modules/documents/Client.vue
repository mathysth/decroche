<script setup>
/** Les documents d'un client : ce qu'on lui a envoyé, à retrouver ailleurs que dans ses e-mails */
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
    <Page :title="t('Ses documents')" :text="client.name">
      <template v-if="files?.length" #actions>
        <button type="button" class="btn primary" :disabled="busy" @click="area.pick()">
          {{ t('Ajouter un document') }}
        </button>
      </template>

      <p v-if="sending" class="notice" role="status">
        <span class="ellipsis">{{ t('Ajout de {name}…', { name: sending }) }}</span>
      </p>
      <Empty v-if="error && !files" :title="t('Les documents ne s’ouvrent pas')" :text="error">
        <button type="button" class="btn" @click="reload">{{ t('Réessayer') }}</button>
      </Empty>
      <Spinner v-else-if="!files" />
      <template v-else-if="files.length">
        <ListBar>
          <p class="muted">
            {{ t('{count} {count:fichier|fichiers}', { count: files.length }) }}
          </p>
        </ListBar>
        <FileList :files="files" :store="store" />
      </template>
      <Empty
        v-else
        :title="t('Aucun document pour l’instant')"
        :text="
          t(
            'Dépose ici les flyers, propositions ou plans que tu lui envoies, pour les retrouver sans chercher dans tes e-mails.',
          )
        "
      >
        <button type="button" class="btn primary" :disabled="busy" @click="area.pick()">
          {{ t('Ajouter un document') }}
        </button>
      </Empty>
    </Page>
  </DropArea>
</template>
