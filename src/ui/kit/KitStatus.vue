<script setup lang="ts">
/** L'étape d'un client : le point de sa couleur, et son nom */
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
