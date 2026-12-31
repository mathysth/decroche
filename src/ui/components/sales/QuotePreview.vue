<script setup lang="ts">
import { ref, watch } from 'vue';

import { tr } from '../../../shared/i18n';
import type { SaleLine } from '../../../shared/sales';
import { api, errorMessage } from '../../api';
import type { quoteBody } from './quote-draft';

type PreviewDraft = ReturnType<typeof quoteBody> & { lines: SaleLine[]; depositPercent: number };
const props = defineProps<{ draft: PreviewDraft | null }>();

const html = ref('');
const error = ref('');
const loading = ref(false);
const refresh = ref(0);

watch(
  [() => props.draft, refresh],
  ([draft], _, onCleanup) => {
    error.value = '';
    loading.value = !!draft;
    if (!draft) {
      html.value = '';
      return;
    }
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const rendered = await api.post<{ html: string }>('/sales/quotes/preview', draft);
        if (current) html.value = rendered.html;
      } catch (e) {
        if (current) error.value = errorMessage(e);
      } finally {
        if (current) loading.value = false;
      }
    }, 350);

    onCleanup(() => {
      current = false;
      window.clearTimeout(timer);
    });
  },
  { immediate: true },
);
</script>

<template>
  <section class="preview" :aria-label="tr('Aperçu du devis')" :aria-busy="loading">
    <h3>{{ tr('Aperçu du devis') }}</h3>
    <p v-if="error" class="notice danger" role="alert">
      {{ error }}
      <button type="button" class="link" @click="refresh++">{{ tr('Réessayer') }}</button>
    </p>
    <p v-else-if="!draft" class="muted">
      {{ tr('Renseigne le client et au moins une prestation pour afficher l’aperçu.') }}
    </p>
    <p v-else-if="!html" class="muted" role="status">{{ tr('Chargement…') }}</p>
    <iframe v-if="html && !error" :title="tr('Aperçu du devis')" :srcdoc="html" sandbox=""></iframe>
  </section>
</template>

<style scoped>
.preview {
  display: grid;
  gap: var(--s3);
}

.preview h3 {
  font-size: var(--fs-15);
}

iframe {
  display: block;
  width: 100%;
  height: min(62vh, 680px);
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: white;
}
</style>
