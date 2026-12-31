<script setup lang="ts">
defineProps<{ label: string; editLabel: string; previewLabel: string }>();
const preview = defineModel<boolean>({ required: true });
</script>

<template>
  <div class="seg qs-mode" role="group" :aria-label="label">
    <button
      type="button"
      class="seg-btn"
      :class="{ 'is-on': !preview }"
      :aria-pressed="!preview"
      @click="preview = false"
    >
      {{ editLabel }}
    </button>
    <button
      type="button"
      class="seg-btn"
      :class="{ 'is-on': preview }"
      :aria-pressed="preview"
      @click="preview = true"
    >
      {{ previewLabel }}
    </button>
  </div>
</template>
