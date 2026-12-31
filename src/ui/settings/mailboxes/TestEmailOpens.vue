<script setup lang="ts">
/** L'e-mail de test, une fois parti : la page dit toute seule quand il est ouvert */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import type { EmailOpens } from '../../../shared/email-tracking';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { aboutOpens, opensText } from '../../clients/opens';
import Icon from '../../components/Icon.vue';
import type { TestEmail } from './test-email';

const props = defineProps<{ email: TestEmail }>();

const opens = ref<EmailOpens | null>(null);
async function look(): Promise<void> {
  if (document.hidden) return;
  const query = new URLSearchParams({ message: props.email.messageId });
  // Une coupure ne change rien : on redemande dans un instant
  opens.value = await api
    .get<EmailOpens>(`/outbox/mailboxes/${props.email.boxId}/test-email?${query}`)
    .catch(() => opens.value);
}
let timer = 0;
onMounted(() => {
  void look();
  timer = window.setInterval(look, 4000);
  document.addEventListener('visibilitychange', look);
});
onBeforeUnmount(() => {
  window.clearInterval(timer);
  document.removeEventListener('visibilitychange', look);
});

const opened = computed(() => !!opens.value?.openedAt);
</script>

<template>
  <div role="status">
    <p class="state">
      <Icon :name="opened ? 'eye' : 'clock'" :size="18" />
      <span
        ><b>{{ opens ? opensText(opens) : tr('Envoyé') }}</b> {{ email.to }}</span
      >
    </p>
    <p class="muted small">
      {{
        opens && (opens.openedAt || opens.maybeOpenedAt)
          ? aboutOpens(opens)
          : tr('Attends 10 secondes, ouvre-le dans ta messagerie, puis reviens ici.')
      }}
    </p>
  </div>
</template>

<style scoped>
.state {
  display: flex;
  align-items: center;
  gap: var(--s2);
  overflow-wrap: anywhere;
}
</style>
