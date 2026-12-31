<script setup lang="ts">
defineProps<{ issuer: string; title: string }>();
</script>

<template>
  <article class="qsheet">
    <header class="qs-head">
      <p class="qs-venue">{{ issuer }}</p>
      <p class="qs-title">{{ title }}</p>
    </header>
    <slot />
  </article>
</template>

<style src="./quoteSheet.css"></style>
