<script setup lang="ts">
/** Un appel pas encore noté attend pendant qu'on regarde autre chose (un autre client, le calculateur) : un geste y ramène. */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import Handset from '../brand/Handset.vue';
import { leadName, leads } from '../leads';
import { toNote } from './call';

const props = defineProps<{
  /** Client dont la conversation est ouverte : son appel est déjà sous les yeux */
  except?: number;
}>();

const lead = computed(() => {
  const ids = toNote.value.map((form) => form.leadId).filter((id) => id !== props.except);
  return leads.value.find(({ id }) => id === ids[0]) ?? null;
});
</script>

<template>
  <RouterLink v-if="lead" :to="`/clients/${lead.id}/discussion`" class="call-pill">
    <Handset :size="20" />
    <span class="ellipsis">{{
      tr('L’appel avec {name} n’est pas noté', { name: leadName(lead) })
    }}</span>
    <b>{{ tr('Y revenir') }}</b>
  </RouterLink>
</template>

<style scoped>
.call-pill {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 6px 20px 6px 18px;
  border-radius: 24px;
  background: var(--primary);
  color: var(--on-primary);
  font-weight: 550;
}

.call-pill:hover {
  background: var(--primary-hover);
}

b {
  flex: none;
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
