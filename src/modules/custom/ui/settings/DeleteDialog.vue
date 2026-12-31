<script setup lang="ts">
/** Supprimer un module et tout ce qu'il contient : on dit combien, et on propose d'emporter une copie d'abord */
import { computed } from 'vue';

import { FormDialog, Icon } from '../../../../sdk/components';
import { api, tr } from '../../../../sdk/ui';

import type { OwnedModule } from '../../shared/definition';
import { API, countText, download, LANG } from '../modules';

const props = defineProps<{ module: OwnedModule }>();
const emit = defineEmits<{ deleted: [modules: OwnedModule[]]; close: [] }>();
const path = computed(() => `${API}/definitions/${props.module.id}`);

const remove = async (): Promise<void> =>
  emit('deleted', await api.delete<OwnedModule[]>(path.value));
</script>

<template>
  <FormDialog
    :title="tr('Supprimer {name} ?', { name: module.name })"
    :submit-label="tr('Supprimer le module')"
    :submit="remove"
    danger
    @close="emit('close')"
  >
    <p>
      {{
        module.entries
          ? tr('Avec lui, tu perds {what}. Rien ne revient.', {
              what: countText(module, module.entries),
            })
          : tr('Il ne contient rien. Il ne reviendra pas.')
      }}
    </p>
    <div class="copies">
      <p class="muted small">
        {{ tr('Pour ne plus le voir, il suffit de l’éteindre. Sinon, garde d’abord une copie :') }}
      </p>
      <div class="row">
        <button
          v-if="module.entries"
          type="button"
          class="btn sm"
          @click="download(`${path}/entries.csv?${LANG}`)"
        >
          <Icon name="download" :size="16" />{{ tr('Ses données en CSV') }}
        </button>
        <button type="button" class="btn sm" @click="download(`${path}/file`)">
          <Icon name="download" :size="16" />{{ tr('Son modèle') }}
        </button>
      </div>
    </div>
  </FormDialog>
</template>

<style scoped>
.copies {
  display: grid;
  gap: var(--s2);
}
</style>
