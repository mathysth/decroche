<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import { EmptyState, SectionPage, SignedPdf } from '../../../sdk/components';
import { api, errorMessage, type Sale, tr } from '../../../sdk/ui';

import { contractOf } from '../shared/contracts';
import NewContract from './NewContract.vue';

const sales = ref<Sale[] | null>(null);
const query = ref('');
const error = ref('');
const creating = ref(false);
const rows = computed(() => {
  const match = query.value.trim().toLocaleLowerCase();
  return (sales.value ?? []).flatMap((sale) => {
    const contract = contractOf(sale);
    const text = `${sale.clientName} ${contract?.title ?? ''}`.toLocaleLowerCase();
    return contract && text.includes(match) ? [{ sale, contract }] : [];
  });
});

async function load(): Promise<void> {
  error.value = '';
  try {
    sales.value = await api.get<Sale[]>('/modules/contracts');
  } catch (e) {
    error.value = errorMessage(e);
  }
}

onMounted(load);
</script>

<template>
  <SectionPage :title="tr('Contrats')">
    <template v-if="sales?.length" #actions>
      <button type="button" class="btn primary" @click="creating = true">
        {{ tr('Nouveau contrat') }}
      </button>
    </template>
    <p v-if="error" class="notice danger" role="alert">
      {{ error }} <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <p v-else-if="sales === null" class="muted" role="status">{{ tr('Chargement…') }}</p>
    <EmptyState
      v-else-if="!sales.length"
      :title="tr('Aucun contrat')"
      :text="tr('Choisis un client et ce qu’il t’achète : le contrat reprend le reste.')"
    >
      <button type="button" class="btn primary" @click="creating = true">
        {{ tr('Nouveau contrat') }}
      </button>
    </EmptyState>
    <template v-else>
      <input
        v-model="query"
        type="search"
        :aria-label="tr('Chercher un contrat')"
        :placeholder="tr('Chercher un contrat')"
      />
      <p v-if="!rows.length" class="muted">{{ tr('Aucun contrat ne correspond.') }}</p>
      <ul class="list-plain contracts">
        <li v-for="{ sale, contract } in rows" :key="sale.id">
          <div class="contract">
            <div class="grow">
              <h2>{{ contract.title }}</h2>
              <RouterLink v-if="sale.leadId" class="link" :to="`/clients/${sale.leadId}/sales`">
                {{ sale.clientName }}
              </RouterLink>
              <span v-else>{{ sale.clientName }}</span>
              <p class="muted small">
                {{
                  contract.acceptedOn
                    ? tr('Contrat accepté')
                    : contract.finalizedAt
                      ? tr('Contrat validé')
                      : tr('Brouillon')
                }}
              </p>
            </div>
            <div class="actions">
              <RouterLink class="btn sm" :to="`/sales/contracts/${sale.id}`">{{
                tr('Ouvrir le contrat')
              }}</RouterLink>
              <SignedPdf
                v-if="contract.finalizedAt"
                :endpoint="`/modules/contracts/${sale.id}/signed`"
                :signed-at="contract.signedAt"
                @uploaded="load"
              />
            </div>
          </div>
        </li>
      </ul>
    </template>
    <NewContract v-if="creating" @close="creating = false" />
  </SectionPage>
</template>

<style scoped>
.contracts {
  margin-top: var(--s4);
}

.contract {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s3);
  padding: var(--s4) 0;
  border-bottom: 1px solid var(--line);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}
</style>
