<script setup>
/** Le contrat d'une vente, à l'adresse contract/<numéro de la vente> */
import { computed, watch } from 'vue';
import { core, t, useAsync, usePlace } from 'decroche';

import Draft from '../parts/Draft.vue';
import Validated from '../parts/Validated.vue';

const place = usePlace();
const saleId = computed(() => Number(place.value.rest[0]));

const { data, error, reload } = useAsync(async () => {
  const [sale, [contract = null]] = await Promise.all([
    core.sales.get({ id: saleId.value }),
    core.data.list({ collection: 'contracts', where: { saleId: saleId.value } }),
  ]);
  if (contract?.finalizedAt) return { sale, contract };
  const quoteId = contract ? contract.quoteId : sale.quotes[0]?.id;
  const [seller, templates, quote, client] = await Promise.all([
    core.sales.seller(),
    core.data.list({ collection: 'templates' }),
    quoteId ? core.sales.quote({ id: quoteId }) : null,
    sale.clientId ? core.clients.get({ id: sale.clientId }) : null,
  ]);
  return { sale, contract, seller, templates, quote, legal: client?.legal ?? null };
});
watch(saleId, (id) => id && reload());

/** D'où l'on vient : la fiche du client, les ventes, ou la liste des contrats */
const back = computed(() => {
  const { from } = place.value.query;
  const clientId = data.value?.sale.clientId;
  if (from === 'client' && clientId) return `/clients/${clientId}/sales`;
  return from === 'deals' ? '/sales/deals' : './';
});
</script>

<template>
  <Page v-if="error || !data" :title="t('Contrat de prestation')" :back="back">
    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else />
  </Page>
  <Validated v-else-if="data.contract?.finalizedAt" v-bind="data" :back="back" @changed="reload" />
  <Draft v-else :key="data.sale.id" v-bind="data" :back="back" @changed="reload" />
</template>
