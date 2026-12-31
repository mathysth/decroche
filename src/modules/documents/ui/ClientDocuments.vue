<script setup lang="ts">
/** Les documents d'un client : ce qu'on lui a envoyé, à retrouver ailleurs que dans ses e-mails */
import { ref } from 'vue';

import { EmptyState, LoadState, PaneHead } from '../../../sdk/components';
import { isAdmin, leadName, tr, useLead } from '../../../sdk/ui';
import type { StoredDocument } from '../shared/documents';
import DocumentItems from './DocumentItems.vue';
import { folderUrl, useDocuments } from './documents';
import DropArea from './DropArea.vue';
import FolderPicker from './FolderPicker.vue';
import ViewSwitch from './ViewSwitch.vue';

const { id, lead } = useLead();
const { data, error, load, busy, sending, add, move, rename, remove } = useDocuments(
  folderUrl(id.value),
);
const moving = ref<StoredDocument | null>(null);
const area = ref<InstanceType<typeof DropArea> | null>(null);
</script>

<template>
  <DropArea ref="area" :folder="{ id, name: lead ? leadName(lead) : '' }" :busy="busy" @add="add">
    <PaneHead
      always
      :back="`/clients/${id}`"
      :back-label="tr('Revenir à l’établissement')"
      :title="tr('Ses documents')"
      :text="lead ? leadName(lead) : undefined"
    >
      <template #actions>
        <button
          v-if="data?.length"
          type="button"
          class="btn primary"
          :disabled="busy"
          @click="area?.pick()"
        >
          {{ tr('Ajouter un document') }}
        </button>
      </template>
    </PaneHead>

    <div class="scroll">
      <div class="flow">
        <p v-if="sending" class="notice" role="status">
          <span class="ellipsis">{{ tr('Ajout de {name}…', { name: sending }) }}</span>
        </p>
        <LoadState :ready="!!data" :error="error" @retry="load">
          <div v-if="data?.length" class="bar">
            <p class="muted">
              {{ tr('{count} {count:fichier|fichiers}', { count: data.length }) }}
            </p>
            <ViewSwitch />
          </div>
          <DocumentItems
            v-if="data?.length"
            :files="data"
            :label="tr('Ses documents')"
            :busy="busy"
            @rename="rename"
            @move="moving = $event"
            @remove="remove"
          />
          <EmptyState
            v-else
            :title="tr('Aucun document pour l’instant')"
            :text="
              tr(
                'Dépose ici les flyers, propositions ou plans que tu lui envoies, pour les retrouver sans chercher dans tes e-mails.',
              )
            "
          >
            <button type="button" class="btn primary" :disabled="busy" @click="area?.pick()">
              {{ tr('Ajouter un document') }}
            </button>
          </EmptyState>
        </LoadState>
      </div>
    </div>
  </DropArea>
  <FolderPicker
    v-if="moving"
    :title="tr('Déplacer le document')"
    :submit-label="tr('Déplacer')"
    :root="isAdmin"
    :except="id"
    @pick="move(moving, $event)"
    @close="moving = null"
  />
</template>

<style scoped>
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s4);
  margin-bottom: var(--s4);
}

.notice {
  margin-bottom: var(--s4);
}
</style>
