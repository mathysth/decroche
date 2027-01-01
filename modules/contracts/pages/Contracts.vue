<script setup>
/** Every contract, and a way to start one: a contract always starts from a sale */
import { computed, ref } from 'vue';
import { core, on, t, useAsync } from 'decroche';

import SaleDialog from '../parts/SaleDialog.vue';
import { statusText } from '../texts.js';

const { data, error, reload } = useAsync(async () => {
  const [contracts, sales] = await Promise.all([
    core.data.list({ collection: 'contracts', desc: true, limit: 5000 }),
    core.sales.list({ limit: 5000 }),
  ]);
  const clients = new Map(sales.map(({ id, clientId }) => [id, clientId]));
  return contracts.map((contract) => ({
    ...contract,
    clientId: clients.get(contract.saleId) ?? null,
    clientName: contract.client.name,
    status: statusText(contract),
  }));
});
on('sale.changed', reload);
const taken = computed(() => new Set(data.value?.map(({ saleId }) => saleId)));

/** Their sales that have no contract yet */
const choosing = ref(null);
const busy = ref(false);
const open = (saleId) => core.ui.go({ to: `contract/${saleId}` });
async function sell({ id: clientId }) {
  choosing.value = null;
  const sale = await core.ui.addSale({
    clientId,
    title: t('What does the contract cover?'),
    yes: t('Continue'),
  });
  if (sale) open(sale.id);
}
async function start() {
  busy.value = true;
  try {
    const client = await core.ui.pickClient({ title: t('Who is the contract for?') });
    if (!client) return;
    const sales = (await core.sales.list({ clientId: client.id })).filter(
      ({ id, status }) => status !== 'lost' && !taken.value.has(id),
    );
    if (sales.length) choosing.value = { client, sales };
    else await sell(client);
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Page :title="t('Contracts')">
    <template #actions>
      <button type="button" class="btn primary" :disabled="!data || busy" @click="start">
        {{ t('New contract') }}
      </button>
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Try again') }}</button>
    </p>
    <Spinner v-else-if="!data" />
    <Empty
      v-else-if="!data.length"
      :title="t('No contracts')"
      :text="t('Pick a client and what they are buying: the contract opens already filled in.')"
    />
    <DataTable
      v-else
      :rows="data"
      :columns="[
        { key: 'title', label: t('Contract') },
        { key: 'clientName', label: t('Client') },
        { key: 'status', label: t('Status') },
        { key: 'startsOn', label: t('Start'), format: 'date' },
      ]"
      searchable
      @open="open($event.saleId)"
    >
      <template #clientName="{ row }">
        <ClientLink v-if="row.clientId" :id="row.clientId" :name="row.clientName" />
        <template v-else>{{ row.clientName }}</template>
      </template>
      <template #status="{ row }">
        {{ row.status }}
        <span v-if="row.signedAt" class="tag">{{ t('Signed PDF') }}</span>
      </template>
    </DataTable>

    <SaleDialog
      v-if="choosing"
      v-bind="choosing"
      @pick="open"
      @other="sell(choosing.client)"
      @close="choosing = null"
    />
  </Page>
</template>
