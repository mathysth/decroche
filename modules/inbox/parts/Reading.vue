<script setup>
/** En train de lire la boîte, ou ce qui l'a empêché */
import { t } from 'decroche';

defineProps({ error: { type: String, default: '' } });
defineEmits(['retry']);
</script>

<template>
  <p v-if="error" class="notice danger" role="alert">
    <span class="grow">{{ error }}</span>
    <button type="button" class="link" @click="$emit('retry')">{{ t('Réessayer') }}</button>
  </p>
  <div v-else class="wait" role="status" :aria-label="t('Lecture de ta boîte')"><Spinner /></div>
</template>

<style scoped>
.wait {
  display: grid;
  place-items: center;
  min-height: 120px;
  color: var(--muted);
}
</style>
