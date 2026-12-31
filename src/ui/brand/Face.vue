<script setup lang="ts">
/** Photo ronde d'un lieu, ou l'initiale de son nom quand il n'y en a pas (ou qu'elle ne se charge pas) */
import { ref, watch } from 'vue';

import { safeUrl } from '../../shared/safe-url';
import { initialOf } from '../format';

const props = withDefaults(defineProps<{ src?: string | null; name: string; size?: number }>(), {
  src: null,
  size: 48,
});

const broken = ref(false);
watch(
  () => props.src,
  () => (broken.value = false),
);
</script>

<template>
  <img
    v-if="src && !broken && safeUrl(src)"
    class="face"
    :src="safeUrl(src) ?? undefined"
    alt=""
    :width="size"
    :height="size"
    loading="lazy"
    decoding="async"
    referrerpolicy="no-referrer"
    @error="broken = true"
  />
  <span
    v-else
    class="face"
    :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.4}px` }"
    aria-hidden="true"
    >{{ initialOf(name) }}</span
  >
</template>

<style scoped>
.face {
  display: grid;
  flex: none;
  place-items: center;
  border-radius: 50%;
  background: var(--face);
  font-weight: 600;
  line-height: 1;
  object-fit: cover;
}
</style>
