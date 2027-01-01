<script setup lang="ts">
/** What a test says: sending and reading are two connections, one may work without the other */
import { computed } from 'vue';

import type { MailboxTestResult } from '../../../shared/outbox';
import { tr, trServer } from '../../../shared/i18n';
import Icon from '../../components/Icon.vue';

const props = defineProps<{ result: MailboxTestResult }>();

const lines = computed(() => [
  { name: tr('Envoyer (SMTP)'), ok: props.result.smtp.ok },
  { name: tr('Lire les réponses (IMAP)'), ok: props.result.imap.ok },
]);
/** A wrong password fails both with the same sentence: once is enough */
const problems = computed(() => [
  ...new Set(
    [props.result.smtp, props.result.imap]
      .filter(({ ok }) => !ok)
      .map(({ message }) => trServer(message)),
  ),
]);
</script>

<template>
  <div role="status">
    <p v-for="line in lines" :key="line.name" class="line" :class="{ 'danger-text': !line.ok }">
      <Icon :name="line.ok ? 'check' : 'x'" :size="18" />
      {{
        line.ok
          ? tr('{name} : ça marche', { name: line.name })
          : tr('{name} : ça ne marche pas', { name: line.name })
      }}
    </p>
    <p v-for="problem in problems" :key="problem" class="muted problem">{{ problem }}</p>
  </div>
</template>

<style scoped>
.line {
  display: flex;
  align-items: center;
  gap: var(--s2);
  min-height: 28px;
}

.problem {
  margin-top: var(--s2);
}
</style>
