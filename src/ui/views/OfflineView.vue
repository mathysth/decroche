<script setup lang="ts">
/** Serveur injoignable à l'ouverture : on le dit et on rappelle tout seul, au lieu de demander un mot de passe */
import { onBeforeUnmount, onMounted, ref } from 'vue';

import { tr } from '../../shared/i18n';
import { api } from '../api';
import BrandMark from '../brand/BrandMark.vue';

const RETRY_MS = 5_000;
const trying = ref(false);
let timer = 0;

async function retry(): Promise<void> {
  if (trying.value) return;
  trying.value = true;
  const answers = await api.get('/auth/state').then(
    () => true,
    () => false,
  );
  if (answers) window.location.reload();
  else trying.value = false;
}

onMounted(() => {
  timer = window.setInterval(retry, RETRY_MS);
  window.addEventListener('online', retry);
});
onBeforeUnmount(() => {
  window.clearInterval(timer);
  window.removeEventListener('online', retry);
});
</script>

<template>
  <main>
    <BrandMark :size="72" :ringing="trying" />
    <div role="status">
      <h1>{{ tr('Ça sonne occupé') }}</h1>
      <p class="text-2">
        {{ tr('Le serveur ne répond pas. Je réessaie toutes les cinq secondes.') }}
      </p>
    </div>
    <button type="button" class="btn" :disabled="trying" @click="retry">
      {{ tr('Réessayer') }}
    </button>
  </main>
</template>

<style scoped>
main {
  display: grid;
  gap: 22px;
  align-content: center;
  justify-items: center;
  height: 100%;
  padding: 24px;
  text-align: center;
}

h1 {
  margin-bottom: 6px;
}
</style>
