<script setup lang="ts">
/**
 * “Prepare the call”: what we want to sell them, their other sites, and what the modules note. Everything follows the
 * client once kept.
 */
import { computed, ref } from 'vue';

import { Fold, ModuleSlot, OtherWebsites, SalesPlanPicker } from '../../../../sdk/components';
import { api, errorMessage, type SalesPlan, toast, tr } from '../../../../sdk/ui';

import { CANDIDATE_PREP } from '../../shared/links';
import type { DiscoveryItem } from '../../shared/types';

const props = defineProps<{ item: DiscoveryItem; replace: (item: DiscoveryItem) => void }>();

const own = computed(() => `/modules/find/items/${props.item.id}`);
const open = ref(props.item.otherWebsites.length > 0 || !!props.item.salesPlan?.productIds.length);

const saving = ref(false);
async function save(request: () => Promise<DiscoveryItem>): Promise<void> {
  saving.value = true;
  try {
    props.replace(await request());
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    saving.value = false;
  }
}
const setPlan = (plan: SalesPlan) =>
  save(() => api.put<DiscoveryItem>(`${own.value}/sales-plan`, plan));
</script>

<template>
  <Fold v-model:open="open" small name="prep" :title="tr('Préparer l’appel')">
    <SalesPlanPicker :plan="item.salesPlan" :disabled="saving" @change="setPlan" />
    <ModuleSlot
      :id="item.id"
      :key="item.id"
      :name="CANDIDATE_PREP"
      :lead-id="item.leadId"
      :disabled="saving"
      @filled="open = true"
    />
    <OtherWebsites
      :urls="item.otherWebsites"
      :endpoint="`${own}/websites`"
      :disabled="saving"
      @changed="replace($event as DiscoveryItem)"
    />
  </Fold>
</template>
