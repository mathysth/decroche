<script setup lang="ts">
/** Favicon du site d'un candidat (http(s) seulement), ou son initiale si le site n'en a pas */
import { computed, ref, watch } from 'vue';

import { initialOf, safeUrl } from '../../../../sdk/ui';

const props = withDefaults(defineProps<{ name: string; website: string | null; size?: number }>(), {
  size: 24,
});

const failed = ref(false);
const loaded = ref(false);
watch(
  () => props.website,
  () => {
    failed.value = false;
    loaded.value = false;
  },
);
const src = computed(() => {
  const site = safeUrl(props.website);
  if (!site) return null;
  try {
    const url = new URL(site);
    // Pages de réseaux sociaux : le favicon serait celui de la plateforme
    if (/(^|\.)(facebook|instagram|linktr|linkedin|tiktok|youtube)\./.test(url.hostname))
      return null;
    return safeUrl(`${url.origin}/favicon.ico`);
  } catch {
    return null;
  }
});
const box = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  fontSize: `${Math.max(12, Math.round(props.size * 0.4))}px`,
}));
</script>

<template>
  <span class="mark" :style="box" aria-hidden="true">
    <span v-if="!loaded">{{ initialOf(name) }}</span>
    <img
      v-if="src && !failed"
      :src="src"
      alt=""
      loading="lazy"
      referrerpolicy="no-referrer"
      :class="{ loaded }"
      @load="loaded = true"
      @error="failed = true"
    />
  </span>
</template>

<style scoped>
/* Un cran plus foncé que ce qui le porte : Brume sur blanc, plus soutenu sur un bloc Brume */
.mark {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  overflow: hidden;
  border-radius: 28%;
  background: var(--btn-bg);
  color: var(--text-2);
  font-weight: 600;
}

.mark img {
  position: absolute;
  inset: 19%;
  opacity: 0;
  width: 62%;
  height: 62%;
  object-fit: contain;
}

.mark img.loaded {
  opacity: 1;
}
</style>
