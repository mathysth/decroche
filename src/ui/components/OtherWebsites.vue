<script setup lang="ts">
/**
 * Autres sites d'un prospect ou d'un candidat, à côté du site principal : page chez un concurrent, ancien
 * site… Avec `endpoint`, on peut en ajouter et en retirer.
 */
import { ref } from 'vue';

import { api, errorMessage } from '../api';
import { toast } from '../feedback';
import FormDialog from './FormDialog.vue';
import Icon from './Icon.vue';
import { pageLabel } from '../leads';
import UiField from './UiField.vue';
import { tr } from '../../shared/i18n';

const props = defineProps<{
  urls: readonly string[];
  /** Route qui ajoute et retire un lien ; absente : lecture seule */
  endpoint?: string;
  disabled?: boolean;
}>();
/** Réponse de la route : la fiche à jour */
const emit = defineEmits<{ changed: [updated: unknown] }>();

const adding = ref(false);
const url = ref('');
const saving = ref(false);

function open(): void {
  url.value = '';
  adding.value = true;
}

async function add(): Promise<void> {
  const updated = await api.patch<unknown>(props.endpoint!, { add: url.value.trim() });
  adding.value = false;
  emit('changed', updated);
}

async function change(body: { add: string } | { remove: string }): Promise<boolean> {
  if (saving.value) return false;
  saving.value = true;
  try {
    emit('changed', await api.patch<unknown>(props.endpoint!, body));
    return true;
  } catch (e) {
    toast(errorMessage(e), 'danger');
    return false;
  } finally {
    saving.value = false;
  }
}
async function remove(link: string): Promise<void> {
  if (await change({ remove: link }))
    toast(tr('Lien retiré'), 'ok', undefined, {
      label: tr('Annuler'),
      run: () => void change({ add: link }),
    });
}
</script>

<template>
  <div class="sites">
    <span v-for="link in urls" :key="link" class="site">
      <a :href="link" target="_blank" rel="noopener noreferrer" :title="link" class="ellipsis">{{
        pageLabel(link)
      }}</a>
      <button
        v-if="endpoint"
        type="button"
        class="remove"
        :disabled="disabled || saving"
        :aria-label="tr('Retirer {pageLabel}', { pageLabel: pageLabel(link) })"
        :title="tr('Retirer ce lien')"
        @click="remove(link)"
      >
        <Icon name="x" :size="14" />
      </button>
    </span>
    <button v-if="endpoint" type="button" class="add" :disabled="disabled" @click="open">
      <Icon name="plus" :size="15" />{{ tr('Ajouter un site') }}
    </button>
    <FormDialog
      v-if="adding"
      :title="tr('Ajouter un site')"
      :hint="tr('Son propre site, sa page chez un concurrent, une billetterie…')"
      :submit-label="tr('Ajouter')"
      :disabled="!url.trim()"
      :submit="add"
      @close="adding = false"
    >
      <UiField :label="tr('Adresse du site')">
        <input
          v-model="url"
          type="text"
          inputmode="url"
          maxlength="2000"
          placeholder="https://…"
          autocomplete="off"
        />
      </UiField>
    </FormDialog>
  </div>
</template>

<style scoped>
.sites {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px var(--s3);
  min-width: 0;
  max-width: 100%;
}

.site {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 320px;
}

.remove,
.add {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-14);
  cursor: pointer;
}

.add:first-child {
  margin-left: -6px;
}

.remove:hover:not(:disabled),
.add:hover:not(:disabled) {
  background: var(--btn-bg);
  color: var(--text);
}

@media (max-width: 860px) {
  .remove,
  .add {
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
