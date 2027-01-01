<script setup lang="ts">
/**
 * Header of a content area: back (on phones, or everywhere with `always`), title, then the actions on the right. The
 * default slot replaces the title when more than a name is needed (photo, stage).
 */
import type { RouteLocationRaw } from 'vue-router';

import Icon from '../components/Icon.vue';

defineProps<{
  /** An address, or what to do (in a module's isolated page, without an address) */
  back: RouteLocationRaw | (() => void);
  /** Where back leads: “Back to searches” */
  backLabel: string;
  title?: string;
  text?: string;
  always?: boolean;
}>();
</script>

<template>
  <header class="pane-head">
    <button
      v-if="typeof back === 'function'"
      type="button"
      class="back"
      :class="{ always }"
      :aria-label="backLabel"
      :title="backLabel"
      @click="back"
    >
      <Icon name="chevronLeft" :size="22" />
    </button>
    <RouterLink
      v-else
      :to="back"
      class="back"
      :class="{ always }"
      :aria-label="backLabel"
      :title="backLabel"
      ><Icon name="chevronLeft" :size="22"
    /></RouterLink>
    <slot>
      <div class="title">
        <h1>{{ title }}</h1>
        <p v-if="text" class="ellipsis">{{ text }}</p>
      </div>
    </slot>
    <div v-if="$slots.actions" class="actions"><slot name="actions" /></div>
  </header>
</template>

<style scoped>
.pane-head {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--s3);
  min-height: var(--head-h);
  padding: 12px 20px 12px 28px;
  border-bottom: 1px solid var(--line);
}

.back {
  display: none;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-left: -14px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  border-radius: var(--r);
}

.back.always {
  display: grid;
}

.back:hover {
  background: var(--btn-bg);
}

.title {
  flex: 1;
  min-width: 0;
}

h1 {
  display: -webkit-box;
  overflow: hidden;
  font-size: var(--fs-18);
  line-height: 1.3;
  letter-spacing: -0.015em;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

p {
  color: var(--muted);
  font-size: var(--fs-14);
}

.actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--s2);
}

@media (max-width: 860px) {
  .pane-head {
    gap: 4px;
    padding: 8px 12px 8px 4px;
  }

  .back {
    display: grid;
    margin-left: 0;
  }
}
</style>
