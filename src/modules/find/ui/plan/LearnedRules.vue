<script setup lang="ts">
/**
 * Ce que tes refus lui ont appris, repris dans cette recherche. Elle garde ses consignes d'origine : si elles ont
 * changé depuis, on les remplace d'un clic.
 */
import { ref } from 'vue';

import { api, errorMessage, toast, tr } from '../../../../sdk/ui';

import type { DiscoverySearchDetail } from '../../shared/types';

const props = defineProps<{
  search: DiscoverySearchDetail;
  disabled: boolean;
  update: (search: DiscoverySearchDetail) => void;
}>();

const busy = ref(false);
async function refresh(): Promise<void> {
  busy.value = true;
  try {
    props.update(
      await api.post<DiscoverySearchDetail>(
        `/modules/find/searches/${props.search.id}/rules/refresh`,
      ),
    );
    toast(tr('Consignes mises à jour'));
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <ul v-if="search.learnedRules.length">
    <li v-for="rule in search.learnedRules" :key="rule.id">{{ rule.text }}</li>
  </ul>
  <p v-else class="muted">
    {{ tr('Rien pour l’instant. J’apprends quand tu dis pourquoi tu écartes un lieu.') }}
  </p>
  <p v-if="search.learnedRulesOutdated" class="notice info">
    <span class="grow">{{ tr('Les consignes ont changé depuis cette recherche.') }}</span>
    <button type="button" class="link" :disabled="disabled || busy" @click="refresh">
      {{ tr('Prendre les nouvelles') }}
    </button>
  </p>
</template>

<style scoped>
ul {
  display: grid;
  gap: 6px;
  margin: 0;
  padding-left: 20px;
}

li::marker {
  color: var(--muted);
}

.notice {
  margin-top: var(--s3);
}
</style>
