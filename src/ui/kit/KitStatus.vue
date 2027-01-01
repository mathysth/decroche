<script setup lang="ts">
/** A client's stage: the dot in its color, and its name */
defineProps<{ client: { statusLabel: string; statusColor: string } }>();
</script>

<template>
  <span class="status">
    <span class="status-dot" :style="{ background: client.statusColor }" aria-hidden="true"></span
    >{{ client.statusLabel }}
  </span>
</template>

<style scoped>
.status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}
</style>
