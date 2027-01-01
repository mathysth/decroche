<script setup>
/** Reading the mailbox, or what prevented it */
import { t } from 'decroche';

defineProps({ error: { type: String, default: '' } });
defineEmits(['retry']);
</script>

<template>
  <p v-if="error" class="notice danger" role="alert">
    <span class="grow">{{ error }}</span>
    <button type="button" class="link" @click="$emit('retry')">{{ t('Try again') }}</button>
  </p>
  <div v-else class="wait" role="status" :aria-label="t('Reading your mailbox')"><Spinner /></div>
</template>

<style scoped>
.wait {
  display: grid;
  place-items: center;
  min-height: 120px;
  color: var(--muted);
}
</style>
