<script setup lang="ts">
/** An e-mail scheduled, failed or sent: to whom, which one, when, and what happened */
import { computed } from 'vue';

import type { OutgoingEmailView } from '../../../shared/outbox';
import { TEXT_KIND_LABELS } from '../../../shared/types';
import { tr, trServer, withColon } from '../../../shared/i18n';
import { momentInText } from '../../clients/words';
import { stopReason } from './reason';
import { departure } from './times';

const props = defineProps<{
  email: OutgoingEmailView;
  /** Say from which mailbox: pointless when there is only one */
  from: boolean;
}>();

const line = computed(() => {
  const { status, scheduledFor, sentAt, dryRun, error } = props.email;
  const step = TEXT_KIND_LABELS[props.email.step];
  if (status === 'failed') return error ? `${withColon(step)} ${trServer(error)}` : step;
  if (status === 'canceled') {
    const reason = stopReason(error);
    return reason
      ? tr('{step} ne partira pas : {reason}', { step, reason })
      : tr('{step} ne partira pas', { step });
  }
  if (status === 'sending') return tr('{step}, en ce moment', { step });
  if (status === 'sent' && dryRun) return tr('{step}, un essai : rien n’est parti', { step });
  const when = sentAt ? momentInText(sentAt) : scheduledFor ? departure(scheduledFor) : null;
  return when ? tr('{step}, {when}', { step, when }) : step;
});
const planned = computed(() => props.email.status === 'scheduled');
</script>

<template>
  <li class="cell">
    <div class="label">
      <RouterLink :to="`/clients/${email.leadId}`" class="client">{{ email.leadName }}</RouterLink>
      <small>{{ line }}</small>
      <!-- A failed send retries on its own: the reason stays written while the new attempt is pending -->
      <small v-if="planned && email.error" class="danger-text">{{ trServer(email.error) }}</small>
      <small v-if="planned && email.dryRun">{{ tr('Un essai : rien ne partira vraiment') }}</small>
      <small v-if="from && email.mailbox" class="address">{{
        tr('Depuis {address}', { address: email.mailbox.address })
      }}</small>
    </div>
    <slot></slot>
  </li>
</template>

<style scoped>
.client {
  width: fit-content;
}

.client:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.label .danger-text {
  color: var(--danger);
}

.address {
  overflow-wrap: anywhere;
}
</style>
