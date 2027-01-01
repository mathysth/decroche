<script setup lang="ts">
/**
 * A client's photo full size: where it comes from, its real size, what the modules say about it. ← → to switch, Escape
 * or a click outside to close, and you can swipe with a finger. Native dialog (<dialog>): the page behind is inert and
 * focus returns to the thumbnail. Usage: <PhotoViewer v-model:index="open" :photos="list" />, index null = closed.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import { safeUrl } from '../../shared/safe-url';
import type { ViewerPhoto } from '../photos';
import Icon from './Icon.vue';

const props = defineProps<{ photos: ViewerPhoto[]; index: number | null }>();
const emit = defineEmits<{ 'update:index': [index: number | null] }>();

const total = computed(() => props.photos.length);
/** The list may have shrunk since the click */
const at = computed(() =>
  props.index === null || !total.value ? null : Math.min(props.index, total.value - 1),
);
const current = computed(() => (at.value === null ? null : props.photos[at.value]!));
const src = computed(() => safeUrl(current.value?.url));
const tags = computed(() => current.value?.marks.flatMap(({ tag }) => tag ?? []) ?? []);
const pageHref = computed(() => safeUrl(current.value?.origin.pageUrl));

const neighbour = (step: number) => ((at.value ?? 0) + step + total.value) % total.value;
function go(step: number): void {
  if (total.value > 1) emit('update:index', neighbour(step));
}

/* ---- Open and close ------------------------------------------------------------------------------------------------- */
const dialog = ref<HTMLDialogElement | null>(null);
const close = () => dialog.value?.close();
watch(
  () => at.value !== null,
  async (open) => {
    // Content first: focus goes to its first button, “Close”
    await nextTick();
    if (open) dialog.value?.showModal();
    else close();
  },
  { immediate: true },
);
onBeforeUnmount(close);

function onClick({ target }: MouseEvent): void {
  if (target instanceof HTMLElement && target.hasAttribute('data-backdrop')) close();
}

let touch: { x: number; y: number } | null = null;
function onTouchStart({ touches }: TouchEvent): void {
  const [finger] = touches;
  // With two fingers, we zoom
  touch = finger && touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null;
}
/** Left or right to change photo, downward to close */
function onTouchEnd({ changedTouches }: TouchEvent): void {
  const [finger] = changedTouches;
  if (!touch || !finger) return;
  const [dx, dy] = [finger.clientX - touch.x, finger.clientY - touch.y];
  touch = null;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  else if (dy > 96 && dy > Math.abs(dx) * 1.5) close();
}

/* ---- The photo ------------------------------------------------------------------------------------------------------ */
const state = ref<'loading' | 'ready' | 'broken'>('loading');
const natural = ref<{ width: number; height: number } | null>(null);
function onLoad({ target }: Event): void {
  const { naturalWidth: width, naturalHeight: height } = target as HTMLImageElement;
  natural.value = { width, height };
  state.value = 'ready';
}
/** Its real size; in the meantime, the one their site declares */
const size = computed(() => {
  if (natural.value) return tr('{width} × {height} px', natural.value);
  const { width, height } = current.value?.origin ?? {};
  return width && height ? tr('{width} × {height} px annoncés', { width, height }) : null;
});

/** An application message would appear behind the dialog: the button answers by itself */
const copied = ref<boolean | null>(null);
const copyLabel = computed(() => {
  if (copied.value === null) return tr('Copier le lien');
  return copied.value ? tr('Lien copié') : tr('Copie impossible');
});
let timer: number | undefined;
async function copyLink(): Promise<void> {
  try {
    await navigator.clipboard.writeText(current.value!.url);
    copied.value = true;
  } catch {
    copied.value = false;
  }
  window.clearTimeout(timer);
  timer = window.setTimeout(() => (copied.value = null), 2000);
}

/** Neighboring photos load in advance: moving to the next one takes no wait */
function preload(): void {
  if (total.value < 2) return;
  for (const step of [1, -1]) {
    const url = safeUrl(props.photos[neighbour(step)]?.url);
    if (url) Object.assign(new Image(), { referrerPolicy: 'no-referrer', src: url });
  }
}

watch(
  () => current.value?.url,
  (url) => {
    state.value = 'loading';
    natural.value = null;
    copied.value = null;
    if (url) preload();
  },
  { immediate: true },
);
</script>

<template>
  <dialog
    ref="dialog"
    class="viewer"
    :aria-label="tr('Photo en grand')"
    @close="emit('update:index', null)"
    @click="onClick"
    @keydown.left.exact.prevent="go(-1)"
    @keydown.right.exact.prevent="go(1)"
  >
    <template v-if="current">
      <header data-backdrop>
        <p v-if="total > 1" class="num" aria-live="polite">
          {{ tr('{done} sur {total}', { done: at! + 1, total }) }}
        </p>
        <button
          type="button"
          class="btn icon round"
          :aria-label="tr('Fermer (Échap)')"
          :title="tr('Fermer (Échap)')"
          @click="close"
        >
          <Icon name="x" :size="20" />
        </button>
      </header>

      <div class="stage" data-backdrop @touchstart.passive="onTouchStart" @touchend="onTouchEnd">
        <p v-if="!src || state === 'broken'">
          {{ tr('Elle ne s’affiche pas ici : leur site l’a peut-être retirée.') }}
        </p>
        <template v-else>
          <img
            :key="src"
            :src="src"
            :alt="current.origin.alt ?? current.caption ?? tr('Photo du client')"
            :class="state"
            referrerpolicy="no-referrer"
            @load="onLoad"
            @error="state = 'broken'"
          />
          <span v-if="state === 'loading'" class="ring" aria-hidden="true"></span>
        </template>

        <template v-if="total > 1">
          <button
            type="button"
            class="btn icon round prev"
            :aria-label="tr('Photo précédente (←)')"
            :title="tr('Photo précédente (←)')"
            @click="go(-1)"
          >
            <Icon name="chevronLeft" :size="22" />
          </button>
          <button
            type="button"
            class="btn icon round next"
            :aria-label="tr('Photo suivante (→)')"
            :title="tr('Photo suivante (→)')"
            @click="go(1)"
          >
            <Icon name="chevronRight" :size="22" />
          </button>
        </template>
      </div>

      <footer data-backdrop>
        <div class="about">
          <p v-if="current.caption || tags.length" class="row">
            <b v-if="current.caption">{{ current.caption }}</b>
            <span v-for="tag in tags" :key="tag.text" class="tag" :class="tag.tone">{{
              tag.text
            }}</span>
          </p>
          <p class="muted small">
            <a
              v-if="pageHref"
              :href="pageHref"
              target="_blank"
              rel="noopener noreferrer"
              :title="tr('Ouvrir la page : {pageHref}', { pageHref })"
              >{{ current.origin.label }}</a><template v-else>{{ current.origin.label }}</template
            ><template v-if="size">, {{ size }}</template>
          </p>
          <template v-for="{ note } in current.marks" :key="note">
            <p v-if="note" class="muted small">{{ note }}</p>
          </template>
        </div>
        <div class="row">
          <a
            v-if="src"
            class="btn"
            :href="src"
            target="_blank"
            rel="noopener noreferrer"
            referrerpolicy="no-referrer"
            ><Icon name="external" :size="16" />{{ tr('Ouvrir l’original') }}</a
          >
          <button type="button" class="btn" @click="copyLink">
            <Icon :name="copied ? 'check' : 'link'" :size="16" />
            <span aria-live="polite">{{ copyLabel }}</span>
          </button>
        </div>
      </footer>
    </template>
  </dialog>
</template>

<style scoped>
.viewer {
  /* On an Ink background, text and buttons turn light */
  --text: var(--on-primary);
  --muted: color-mix(in srgb, var(--on-primary) 72%, var(--primary));
  --btn-bg: color-mix(in srgb, var(--on-primary) 14%, var(--primary));
  --btn-hover: color-mix(in srgb, var(--on-primary) 26%, var(--primary));

  position: fixed;
  inset: 0;
  width: 100vw;
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: var(--primary);
  color: var(--text);
  overscroll-behavior: contain;
}

.viewer[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
}

header {
  display: flex;
  align-items: center;
  min-height: 64px;
  padding: var(--s2) var(--s4) var(--s2) var(--s5);
}

header .btn {
  margin-left: auto;
}

.round {
  border-radius: 50%;
}

/*
 * The photo gets all the room between the header and the caption, minus that of the arrows: nothing moves from one
 * photo to the next
 */
.stage {
  position: relative;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  min-height: 0;
  padding: 0 calc(var(--control-h) + var(--s4) * 2);
  touch-action: pan-y pinch-zoom;
}

img {
  max-width: 100%;
  max-height: 100%;
  border-radius: var(--r-sm);
  object-fit: contain;
  transition: opacity var(--t-mid) var(--ease);
  user-select: none;
}

img.loading {
  opacity: 0;
}

.stage > p {
  max-width: 44ch;
  text-align: center;
}

.ring {
  position: absolute;
  width: 28px;
  height: 28px;
  border: 3px solid var(--btn-hover);
  border-top-color: var(--text);
  border-radius: 50%;
  animation: turn 0.9s linear infinite;
}

@keyframes turn {
  to {
    transform: rotate(360deg);
  }
}

.prev,
.next {
  position: absolute;
  top: calc(50% - var(--control-h) / 2);
}

.prev {
  left: var(--s4);
}

.next {
  right: var(--s4);
}

footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3) var(--s6);
  min-height: 84px;
  padding: var(--s3) var(--s5) var(--s4);
}

.about {
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 860px) {
  .stage {
    padding: 0;
  }

  .prev {
    left: var(--s2);
  }

  .next {
    right: var(--s2);
  }

  footer {
    flex-direction: column;
    align-items: stretch;
    padding: var(--s3) var(--s4) calc(var(--s4) + env(safe-area-inset-bottom));
  }

  footer .btn {
    flex: 1;
  }
}
</style>
