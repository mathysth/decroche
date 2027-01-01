<script setup>
/** The competitors of a company that was found; `server.js` hands them to the client it becomes */
import { ref } from 'vue';
import { core, useAsync, useFound } from 'decroche';

import Picker from './parts/Picker.vue';
import { list, loadCompetitors } from './store.js';

const found = useFound();
/** Already kept: we write on the client */
const place = () => {
  const { id, clientId } = found.value;
  return clientId
    ? { collection: 'clients', filter: { clientId }, data: { clientId } }
    : { collection: 'found', filter: { where: { foundId: id } }, data: { foundId: id } };
};
const { data, error, reload } = useAsync(async () => {
  const { collection, filter } = place();
  const [competitors, links] = await Promise.all([loadCompetitors(), list(collection, filter)]);
  if (links.length) core.ui.reveal();
  return { competitors, links };
});

const busy = ref(false);
async function run(change) {
  busy.value = true;
  try {
    await change();
    await reload();
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  } finally {
    busy.value = false;
  }
}
const add = (competitorId) =>
  run(() => {
    const { collection, data } = place();
    return core.data.create({ collection, data: { ...data, competitorId } });
  });
const remove = ({ id }) => run(() => core.data.remove({ collection: place().collection, id }));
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
  />
</template>
