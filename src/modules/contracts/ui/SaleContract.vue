<script setup lang="ts">
/** Le contrat d'une vente, sur la fiche du client */
import { computed } from 'vue';

import { SignedPdf } from '../../../sdk/components';
import { isAdmin, type SaleSlotEmits, type SaleSlotProps, tr } from '../../../sdk/ui';
import { contractOf } from '../shared/contracts';

const props = defineProps<SaleSlotProps>();
const emit = defineEmits<SaleSlotEmits>();
const contract = computed(() => contractOf(props.sale));
</script>

<template>
  <section v-if="isAdmin" class="contract">
    <h3>{{ tr('Contrat') }}</h3>
    <p v-if="contract" class="muted small">{{ contract.title }}</p>
    <RouterLink class="btn sm" :to="`/sales/contracts/${sale.id}?from=client`">{{
      contract ? tr('Ouvrir le contrat') : tr('Rédiger un contrat')
    }}</RouterLink>
    <SignedPdf
      v-if="contract?.finalizedAt"
      :endpoint="`/modules/contracts/${sale.id}/signed`"
      :signed-at="contract.signedAt"
      @uploaded="emit('changed')"
    />
  </section>
</template>

<style scoped>
.contract {
  display: grid;
  justify-items: start;
  gap: var(--s2);
}

h3 {
  margin: var(--s5) 0 2px;
}
</style>
