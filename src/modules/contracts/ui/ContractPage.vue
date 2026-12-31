<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { LoadState, SectionPage } from '../../../sdk/components';
import { api, type Sale, tr, useLoad } from '../../../sdk/ui';

import ContractEditor from './ContractEditor.vue';

const props = defineProps<{ saleId: number }>();
const route = useRoute();
const { data: sale, error, load } = useLoad(() => api.get<Sale>(`/sales/${props.saleId}`));

const back = computed(() => {
  if (route.query.from === 'client' && sale.value?.leadId)
    return { to: `/clients/${sale.value.leadId}/sales`, label: tr('Revenir aux ventes du client') };
  if (route.query.from === 'deals') return { to: '/sales/deals', label: tr('Revenir aux ventes') };
  return { to: '/sales/contracts', label: tr('Revenir aux contrats') };
});
</script>

<template>
  <ContractEditor v-if="sale" :sale="sale" :back="back" />
  <SectionPage v-else :title="tr('Contrat de prestation')" :back="back">
    <LoadState :ready="false" :error="error" @retry="load" />
  </SectionPage>
</template>
