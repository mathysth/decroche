<script setup lang="ts">
/**
 * Une liste à gauche, un contenu à droite. Sur téléphone, une colonne à la fois : la liste, puis le contenu en plein écran
 * quand `open` est vrai (la navigation du bas se cache).
 */
import { inject, onUnmounted, ref, useId, watch } from 'vue';
import { useRoute } from 'vue-router';

import { tr } from '../../shared/i18n';
import Icon from '../components/Icon.vue';
import { PHONE_QUERY, useMediaQuery } from '../viewport';

import { PANEL_CONTROL, setPane } from './layout';

const props = defineProps<{
  open: boolean;
  /** Nom de la liste, pour les lecteurs d'écran */
  label: string;
}>();

const route = useRoute();
const storage = `decroche.split.${route.path.split('/')[1]}`;
const min = 224;
const max = 560;
const width = ref(Number(localStorage.getItem(`${storage}.width`)) || 320);
const collapsed = ref(localStorage.getItem(`${storage}.collapsed`) === 'true');
const phone = useMediaQuery(PHONE_QUERY);
const sideId = useId();
const panelControl = inject(PANEL_CONTROL, null);
const dragging = ref(false);
const side = ref<HTMLElement | null>(null);
let drag: { pointer: number; x: number; width: number } | null = null;

watch(width, (value) => localStorage.setItem(`${storage}.width`, String(value)));
watch(collapsed, (value) => localStorage.setItem(`${storage}.collapsed`, String(value)));

function showSidebar(): void {
  collapsed.value = false;
}

function resize(next: number): void {
  width.value = Math.max(min, Math.min(max, next));
}
function start(event: PointerEvent): void {
  if (event.button !== 0 || !side.value) return;
  event.preventDefault();
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  drag = { pointer: event.pointerId, x: event.clientX, width: side.value.offsetWidth };
  dragging.value = true;
}
function move(event: PointerEvent): void {
  if (drag?.pointer === event.pointerId) resize(drag.width + event.clientX - drag.x);
}
function stop(): void {
  drag = null;
  dragging.value = false;
}
function byKey(event: KeyboardEvent): void {
  const current = side.value?.offsetWidth ?? width.value;
  if (event.key === 'ArrowLeft') resize(current - 16);
  else if (event.key === 'ArrowRight') resize(current + 16);
  else if (event.key === 'Home') resize(min);
  else if (event.key === 'End') resize(max);
  else return;
  event.preventDefault();
}

const id = Symbol('pane');
watch(
  () => props.open,
  (open) => setPane(id, open),
  { immediate: true },
);
onUnmounted(() => setPane(id, false));
</script>

<template>
  <div
    class="split"
    :class="{ open, collapsed, dragging }"
    :style="{ '--split-width': `${width}px` }"
  >
    <section :id="sideId" ref="side" class="side" :aria-label="label">
      <div class="side-clip" :inert="collapsed && !phone">
        <div class="side-content"><slot name="side" /></div>
      </div>
      <div
        v-if="!collapsed"
        class="split-handle"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="tr('Redimensionner le panneau')"
        :aria-valuemin="min"
        :aria-valuemax="max"
        :aria-valuenow="width"
        @pointerdown="start"
        @pointermove="move"
        @lostpointercapture="stop"
        @keydown="byKey"
      ></div>
    </section>
    <div class="pane">
      <slot :sidebar-collapsed="collapsed && !phone" :show-sidebar="showSidebar" />
    </div>
    <Teleport v-if="panelControl && !phone" :to="panelControl">
      <button
        type="button"
        class="split-toggle"
        :aria-controls="sideId"
        :aria-expanded="!collapsed"
        :aria-label="collapsed ? tr('Afficher le panneau') : tr('Replier le panneau')"
        :title="collapsed ? tr('Afficher le panneau') : tr('Replier le panneau')"
        @click="collapsed = !collapsed"
      >
        <Icon name="panelLeft" :size="20" />
      </button>
    </Teleport>
  </div>
</template>

<style scoped>
.side-clip,
.side-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.split-handle {
  display: none;
}

.split-toggle {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: none;
  color: var(--muted);
  cursor: pointer;
  transition:
    color var(--t-fast) var(--ease),
    background-color var(--t-fast) var(--ease);
}

.split-toggle:hover,
.split-toggle[aria-expanded='true'] {
  background: var(--sunken);
  color: var(--text);
}

@media (min-width: 861px) {
  .split {
    container-type: inline-size;
    grid-template-columns: auto minmax(0, 1fr);
    --split-open-width: min(var(--split-width), 47cqi);
  }

  .side {
    width: var(--split-open-width);
    border-right: 0;
    box-shadow: inset -1px 0 var(--line);
    transition: width var(--t-mid) var(--ease);
  }

  .collapsed .side {
    width: 0;
  }

  .dragging .side {
    transition: none;
  }

  .side-clip {
    overflow: clip;
  }

  .side-content {
    width: var(--split-open-width);
    padding-right: 1px;
    transition: opacity var(--t-fast) var(--ease);
  }

  .collapsed .side-content {
    opacity: 0;
  }

  .split-handle {
    position: absolute;
    z-index: 4;
    inset: 0 -4px 0 auto;
    display: block;
    width: 8px;
    touch-action: none;
    cursor: col-resize;
  }

  .split-handle:hover,
  .split-handle:focus-visible {
    box-shadow: inset 0 0 0 2px var(--line-strong);
  }
}
</style>
