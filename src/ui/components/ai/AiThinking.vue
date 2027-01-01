<script setup lang="ts">
/**
 * What the AI is doing right now: how long it has been at it, and what it is thinking, as it comes. Once it is done, its
 * thinking folds away.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { tr } from '../../../shared/i18n';
import Spinner from '../Spinner.vue';

const props = defineProps<{
  /** What it has been thinking so far */
  text: string;
  /** Still working */
  working: boolean;
  /** When it started (a date or a timestamp) */
  since?: string | number;
  /** What it is doing, in a few words; otherwise “Thinking” */
  doing?: string;
  /** Its thinking steps aside while there is something better to look at */
  quiet?: boolean;
}>();

/** It comes with a little formatting, useless here */
const shown = computed(() => props.text.replace(/\*\*|`|^#+ /gm, '').trim());

/* ---- How long ---- */
const seconds = ref(0);
const count = (): void => {
  const start = props.since === undefined ? Date.now() : new Date(props.since).getTime();
  seconds.value = Math.max(0, Math.floor((Date.now() - start) / 1000));
};
let clock = 0;
watch(
  () => props.working,
  (working) => {
    window.clearInterval(clock);
    if (!working) return;
    count();
    clock = window.setInterval(count, 1000);
  },
  { immediate: true },
);
onBeforeUnmount(() => window.clearInterval(clock));
const elapsed = computed(() =>
  seconds.value < 60
    ? tr('{seconds} s', { seconds: seconds.value })
    : tr('{minutes} min {seconds} s', {
        minutes: Math.floor(seconds.value / 60),
        seconds: seconds.value % 60,
      }),
);

/* ---- Its last words stay in sight, unless the reader has scrolled up ---- */
const box = ref<HTMLElement | null>(null);
let following = true;
function onScroll(): void {
  const { scrollHeight, scrollTop, clientHeight } = box.value!;
  following = scrollHeight - scrollTop - clientHeight < 24;
}
watch([shown, () => props.quiet], async () => {
  await nextTick();
  if (box.value && following) box.value.scrollTop = box.value.scrollHeight;
});
</script>

<template>
  <div v-if="working" class="thinking">
    <p class="doing muted">
      <Spinner :size="15" /><span role="status">{{ doing || tr('Thinking') }}</span>
      <span class="num small" aria-hidden="true">{{ elapsed }}</span>
    </p>
    <!-- Read out as it comes, it would drown everything else -->
    <div
      v-if="shown && !quiet"
      ref="box"
      class="words small"
      tabindex="0"
      role="group"
      :aria-label="tr('What the AI is thinking')"
      aria-live="off"
      @scroll.passive="onScroll"
    >
      {{ shown }}
    </div>
  </div>
  <details v-else-if="shown" class="small">
    <summary>{{ tr('What the AI was thinking') }}</summary>
    <div class="words">{{ shown }}</div>
  </details>
</template>

<style scoped>
.thinking,
details {
  width: 100%;
  min-width: 0;
}

.thinking {
  display: grid;
  gap: var(--s2);
}

.doing {
  display: flex;
  align-items: center;
  gap: var(--s2);
}

.words {
  max-height: 168px;
  padding-left: var(--s3);
  overflow-y: auto;
  border-left: 2px solid var(--line-strong);
  color: var(--muted);
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-line;
  scrollbar-width: thin;
}

details {
  color: var(--muted);
}

details .words {
  max-height: 320px;
  margin-top: 6px;
}

summary {
  width: fit-content;
  cursor: pointer;
}
</style>
