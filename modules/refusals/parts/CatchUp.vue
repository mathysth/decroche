<script setup>
/**
 * Refusals the AI has not sorted yet: the ones from before this module, or that failed. Nothing leaves without a
 * click.
 */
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
    title: t('Sort the waiting refusals?'),
    text: t('Notes to read: {count}. It comes out of this month’s AI budget.', {
      count: props.count,
    }),
    yes: t('Sort them'),
  });
  if (!yes) return;
  started.value = true;
  started.value = await attempt(() => core.server.start({ name: 'catchUp' }));
}
</script>

<template>
  <p v-if="working" class="notice info" role="status">
    {{ t('I’m reading your notes, {count} left.', { count }) }}
  </p>
  <div v-else-if="count" class="notice info">
    <span class="grow">{{
      t('{count} {count:refusal isn’t|refusals aren’t} sorted yet.', { count })
    }}</span>
    <button type="button" class="btn sm" @click="start">{{ t('Sort them') }}</button>
  </div>
</template>
