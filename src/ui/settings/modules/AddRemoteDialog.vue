<script setup lang="ts">
/** Ajouter un module distant : son adresse, puis ce qu'il demande, à accepter avant de l'installer */
import { computed, ref } from 'vue';

import type { ModuleInfo, ModuleManifest, ModulePermission } from '../../../shared/modules';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';
import { hostOfModule, permissionLabel } from './remote';

interface Preview {
  url: string;
  manifest: ModuleManifest & { permissions: ModulePermission[] };
}
const emit = defineEmits<{
  close: [];
  added: [result: { id: string; secret: string; modules: ModuleInfo[] }];
}>();

const url = ref('');
const preview = ref<Preview | null>(null);
/** L'adresse a changé depuis : ce qui est montré ne vaut plus */
const shown = computed(() => (preview.value && url.value.trim() ? preview.value : null));

async function submit(): Promise<void> {
  if (!shown.value) {
    preview.value = await api.post<Preview>('/modules/admin/preview', { url: url.value.trim() });
    return;
  }
  emit(
    'added',
    await api.post('/modules/admin', {
      url: shown.value.url,
      permissions: shown.value.manifest.permissions,
    }),
  );
}
</script>

<template>
  <FormDialog
    :title="tr('Ajouter un module distant')"
    :hint="tr('Un service sur internet, écrit par toi ou par quelqu’un en qui tu as confiance.')"
    :submit-label="shown ? tr('Accepter et installer') : tr('Voir ce qu’il demande')"
    :disabled="!url.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('L’adresse du module')">
      <input
        v-model="url"
        type="url"
        required
        maxlength="500"
        autocomplete="off"
        placeholder="https://"
        @input="preview = null"
      />
    </UiField>
    <div v-if="shown" class="preview" role="status">
      <p>
        <strong>{{ shown.manifest.name }}</strong>
        <span class="muted small">{{ hostOfModule(shown.url) }}</span>
      </p>
      <p>{{ shown.manifest.description }}</p>
      <template v-if="shown.manifest.permissions.length">
        <p class="muted">{{ tr('Il pourra :') }}</p>
        <ul>
          <li v-for="permission in shown.manifest.permissions" :key="permission">
            {{ permissionLabel(permission) }}
          </li>
        </ul>
      </template>
    </div>
  </FormDialog>
</template>

<style scoped>
.preview {
  display: grid;
  gap: var(--s2);
  overflow-wrap: anywhere;
}

.preview p span {
  display: block;
}

ul {
  padding-left: 18px;
}
</style>
