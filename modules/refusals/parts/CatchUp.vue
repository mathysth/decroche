<script setup>
/** Des refus que l'IA n'a pas encore rangés : ceux d'avant ce module, ou ratés. Rien ne part sans un clic. */
import { computed, ref } from 'vue';
import { core, on, t } from 'decroche';

import { isWorking } from '../refusals.js';
import { attempt } from '../store.js';

const props = defineProps({ rows: Array, count: Number });

const started = ref(false);
const working = computed(
  () => props.count > 0 && (started.value || props.rows.some((row) => isWorking(row))),
);
on('refusals.changed', ({ data }) => {
  if (data.caughtUp) started.value = false;
});
async function start() {
  const yes = await core.ui.confirm({
    title: t('Ranger les refus en attente ?'),
    text: t('Notes à lire : {count}. C’est pris sur le budget IA du mois.', { count: props.count }),
    yes: t('Les ranger'),
  });
  if (!yes) return;
  started.value = true;
  started.value = await attempt(() => core.server.start({ name: 'catchUp' }));
}
</script>

<template>
  <p v-if="working" class="notice info" role="status">
    {{ t('Je lis tes notes, il en reste {count}.', { count }) }}
  </p>
  <div v-else-if="count" class="notice info">
    <span class="grow">{{
      t('{count} {count:refus n’est pas encore rangé|refus ne sont pas encore rangés}.', { count })
    }}</span>
    <button type="button" class="btn sm" @click="start">{{ t('Les ranger') }}</button>
  </div>
</template>
