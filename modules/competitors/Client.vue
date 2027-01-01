<script setup>
/** A client's competitors on their page, with what they pay each one */
import { ref } from 'vue';
import { core, t, useAsync, useClient } from 'decroche';

import PaidPrice from './parts/PaidPrice.vue';
import Picker from './parts/Picker.vue';
import { list, loadCompetitors, newestFirst } from './store.js';

const client = useClient();
const { data, error, reload } = useAsync(async () => {
  const clientId = client.value.id;
  const [competitors, links, paid] = await Promise.all([
    loadCompetitors(),
    list('clients', { clientId }),
    list('paid', { clientId }),
  ]);
  const prices = paid.length ? await list('prices') : [];
  return {
    competitors,
    links,
    paid: newestFirst(
      paid.flatMap(({ priceId, note }) => {
        const price = prices.find(({ id }) => id === priceId);
        return price ? [{ ...price, note }] : [];
      }),
    ),
  };
});

const busy = ref(false);
async function run(change) {
  busy.value = true;
  try {
    await change();
    await reload();
    return true;
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
    return false;
  } finally {
    busy.value = false;
  }
}
const clientId = () => client.value.id;
const add = (competitorId) =>
  run(() =>
    core.data.create({ collection: 'clients', data: { clientId: clientId(), competitorId } }),
  );
const remove = ({ id }) => run(() => core.data.remove({ collection: 'clients', id }));
/** The price belongs to the whole team; who said it, and the note, only to those who follow this client */
const savePrice = (price, note) =>
  run(async () => {
    const { id: priceId, competitorId } = await core.data.create({
      collection: 'prices',
      data: price,
    });
    await core.data.create({
      collection: 'paid',
      data: { clientId: clientId(), competitorId, priceId, note },
    });
    core.ui.toast({ text: t('Price recorded') });
  });
</script>

<template>
  <p v-if="error" class="small danger-text" role="alert">{{ error }}</p>
  <Picker
    v-else-if="data"
    :competitors="data.competitors"
    :links="data.links"
    :disabled="busy"
    @add="add"
    @remove="remove"
  >
    <template #extra="{ competitor }">
      <PaidPrice
        :competitor="competitor"
        :last="data.paid.find(({ competitorId }) => competitorId === competitor.id)"
        :start-open="data.links.length === 1"
        :disabled="busy"
        :save="savePrice"
      />
    </template>
  </Picker>
</template>
