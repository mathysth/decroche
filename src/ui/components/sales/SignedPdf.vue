<script setup lang="ts">
import { ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { api, errorMessage } from '../../api';
import { confirmAction, toast } from '../../feedback';

const props = defineProps<{ endpoint: string; signedAt?: string | null }>();
const emit = defineEmits<{ uploaded: [at: string] }>();
const picker = ref<HTMLInputElement | null>(null);
const loading = ref(false);

async function choose(): Promise<void> {
  if (
    props.signedAt &&
    !(await confirmAction({
      title: tr('Remplacer le PDF signé ?'),
      confirmLabel: tr('Remplacer'),
    }))
  )
    return;
  picker.value?.click();
}

async function upload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 12 * 1024 * 1024) {
    toast(tr('Le PDF signé doit faire au maximum 12 Mo.'), 'danger');
    return;
  }
  loading.value = true;
  try {
    const { signedAt } = await api.upload<{ signedAt: string }>(props.endpoint, file);
    emit('uploaded', signedAt);
    toast(tr('PDF signé importé'));
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="row pdf-actions">
    <input ref="picker" hidden type="file" accept="application/pdf,.pdf" @change="upload" />
    <a v-if="signedAt" class="btn sm" :href="`/api${endpoint}`" download>{{ tr('PDF signé') }}</a>
    <button type="button" class="btn ghost sm" :disabled="loading" @click="choose">
      {{ signedAt ? tr('Remplacer le PDF signé') : tr('Importer le PDF signé') }}
    </button>
  </div>
</template>

<style scoped>
.pdf-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}
</style>
