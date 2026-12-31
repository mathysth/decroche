<script setup lang="ts">
import { confirmAction, formatMoney, providerName, tr } from '../../../sdk/ui';
import type { RefusalsOverview } from '../shared/refusals';

const props = defineProps<{
  batch: RefusalsOverview['backfill'];
  model: RefusalsOverview['model']['reformulation'];
  queued: number;
  busy: boolean;
}>();
const emit = defineEmits<{ review: [] }>();

async function review(): Promise<void> {
  const { count, estimateUsd } = props.batch;
  const { provider, model } = props.model;
  const ok = await confirmAction({
    title: tr('Reformuler les commentaires en attente ?'),
    message: tr(
      'Commentaires à traiter : {count}, avec {provider} ({model}). Coût estimé : {cost}, compté dans le budget du mois.',
      { count, provider: providerName(provider), model, cost: formatMoney(estimateUsd) },
    ),
    confirmLabel: tr('Reformuler'),
  });
  if (ok) emit('review');
}
</script>

<template>
  <div v-if="queued || batch.count" class="notice info">
    <span v-if="queued" class="grow" role="status">
      {{
        tr('{count} {count:commentaire en cours|commentaires en cours} de reformulation.', {
          count: queued,
        })
      }}
    </span>
    <template v-else>
      <span class="grow">{{
        tr('{count} {count:commentaire à reformuler|commentaires à reformuler}.', {
          count: batch.count,
        })
      }}</span>
      <button type="button" class="btn sm" :disabled="busy" @click="review">
        {{ tr('Reformuler les commentaires') }}
      </button>
    </template>
  </div>
</template>
