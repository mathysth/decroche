<script setup>
/** Le contrat d'une vente, sur la fiche du client */
import { core, t, useAsync, useSale } from 'decroche';

import SignedPdf from './parts/SignedPdf.vue';
import { statusText } from './texts.js';

const sale = useSale();
const { data, error, reload } = useAsync(async () => ({
  contract: (
    await core.data.list({ collection: 'contracts', where: { saleId: sale.value.id } })
  )[0],
}));
</script>

<template>
  <p v-if="error" class="danger-text small">{{ error }}</p>
  <div v-else-if="data" class="stack">
    <p v-if="data.contract">
      {{ data.contract.title }}
      <span class="muted small">{{ statusText(data.contract) }}</span>
    </p>
    <div class="row">
      <button
        type="button"
        class="btn sm"
        @click="core.ui.go({ to: `contract/${sale.id}?from=client` })"
      >
        {{ data.contract ? t('Ouvrir le contrat') : t('Rédiger un contrat') }}
      </button>
      <SignedPdf v-if="data.contract?.finalizedAt" :contract="data.contract" @changed="reload" />
    </div>
  </div>
</template>

<style scoped>
.stack {
  gap: var(--s2);
}
</style>
