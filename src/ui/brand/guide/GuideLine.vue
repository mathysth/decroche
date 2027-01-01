<script setup lang="ts">
/**
 * Opening of the style guide. The page stops and the camera follows the handset cord to the left: château, barge,
 * market hall, party, all drawn by the same cord. The logo stays the verb, only what you pick up changes.
 */
import { computed, inject, onMounted, onUnmounted, reactive, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { CALM_QUERY, useMediaQuery } from '../../viewport';
import BrandWord from '../BrandWord.vue';
import barge from './assets/barge.webp';
import castle from './assets/castle.webp';
import cord from './assets/cord.webp';
import glasses from './assets/glasses.webp';
import hall from './assets/hall.webp';
import { SCROLLER } from './scroller';

const calm = useMediaQuery(CALM_QUERY);
const scroller = inject(SCROLLER)!;

/** Seam between two images: two coils blended into one another */
const FADE = 42;

interface Piece {
  src: string;
  alt: string;
  /** The end of the sentence started by the logo */
  say: string;
  /** Gives all the cords the same thickness */
  k: number;
  /** Where the image meets the one on the left: x position, and cord height, in image pixels */
  cut: number;
  left: number;
  /** Where it meets the one on the right */
  at: number;
  right: number;
  /** Left, right and top of the drawing; nothing to show without it */
  box: [number, number, number] | null;
}
/** Straight cord, taken from the start of the handset image: it extends the line where there is nothing to show */
const PLAIN: Piece = {
  src: cord,
  alt: '',
  say: '',
  k: 0.686,
  cut: 0,
  left: 901.5,
  at: 820,
  right: 901.5,
  box: null,
};
const PIECES: Piece[] = [
  {
    ...PLAIN,
    alt: tr('Un combiné vert décroché, son fil part vers la gauche'),
    at: 1536,
    box: [880, 1500, 90],
  },
  PLAIN,
  {
    src: castle,
    alt: tr('Un château dessiné avec le fil du téléphone'),
    say: tr('un château.'),
    k: 1,
    cut: 0,
    left: 866.5,
    at: 1536,
    right: 922.5,
    box: [273, 1287, 133],
  },
  {
    src: barge,
    alt: tr('Une péniche dessinée avec le même fil'),
    say: tr('une péniche.'),
    k: 1.03,
    cut: 36,
    left: 708,
    at: 1446,
    right: 749.5,
    box: [198, 1345, 177],
  },
  {
    src: hall,
    alt: tr('Une halle dessinée avec le même fil'),
    say: tr('une halle.'),
    k: 1.03,
    cut: 0,
    left: 794,
    at: 1536,
    right: 842,
    box: [232, 1317, 177],
  },
  {
    src: glasses,
    alt: tr('Deux coupes qui trinquent, toujours avec le même fil'),
    say: tr('une soirée.'),
    k: 0.805,
    cut: 0,
    left: 1176,
    at: 1536,
    right: 1176.5,
    box: [205, 1321, 276],
  },
  PLAIN,
];
const SHOWN = PIECES.filter((piece) => piece.box);

/* The images end to end: each one left of the previous one, the cord at the same height at the seam */
let edge = 0;
let line = 0;
const WORLD = PIECES.map((piece, i) => {
  const x = i ? edge + FADE - piece.at * piece.k : 0;
  const y = i ? line - piece.right * piece.k : 0;
  edge = x + piece.cut * piece.k;
  line = y + piece.left * piece.k;
  const mask =
    i < PIECES.length - 1
      ? `linear-gradient(90deg, transparent ${piece.cut}px, #000 ${piece.cut + FADE / piece.k}px)`
      : undefined;
  return { ...piece, x, y, mask };
});

const section = ref<HTMLElement>();
const size = reactive({ w: innerWidth, h: innerHeight });
const progress = ref(0);

/** What the camera sees at each stop: a point of the cord, its zoom, and the cord's height on screen */
const shots = computed(() => {
  const { w, h } = size;
  const tall = w / h < 1.3;
  const band = tall ? Math.min(230, h * 0.27) : h * 0.27;
  return WORLD.filter((piece) => piece.box).map((piece, i) => {
    const y = piece.y + ((piece.left + piece.right) / 2) * piece.k;
    if (!i) {
      const zoom = tall ? Math.min((h - band) / 640, w / 480) : Math.min(h / 640, w / 1000);
      return {
        x: 1054 + (tall ? 8 : 42 / zoom) - w / 2 / zoom,
        y,
        zoom,
        at: h - (tall ? 76 : 58 * zoom),
      };
    }
    const [from, to, top] = piece.box!;
    const high = ((piece.left + piece.right) / 2 - top) * piece.k;
    const base = Math.max(76, h * 0.12);
    const free = h - band - base;
    const zoom = Math.min(free / high, (w * 0.88) / ((to - from) * piece.k));
    return {
      x: piece.x + ((from + to) / 2) * piece.k,
      y,
      zoom,
      at: h - base - (free - high * zoom) * 0.42,
    };
  });
});

const eye = computed(() => {
  const i = Math.min(shots.value.length - 2, Math.floor(progress.value));
  const k = progress.value - i;
  const [a, b] = [shots.value[i]!, shots.value[i + 1]!];
  const mix = (from: number, to: number) => from + (to - from) * k;
  // We step back before leaving, move closer once there: a drawing never goes behind the title
  const near = Math.min(1, Math.max(0, b.zoom < a.zoom ? k * 2.3 : k * 2.3 - 1.3));
  return {
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    at: mix(a.at, b.at),
    zoom: a.zoom * (b.zoom / a.zoom) ** (near * near * (3 - 2 * near)),
  };
});
function place(piece: (typeof WORLD)[number]) {
  const { x, y, at, zoom } = eye.value;
  const left = (piece.x - x) * zoom + size.w / 2;
  const top = (piece.y - y) * zoom + at;
  return {
    transform: `translate3d(${left}px, ${top}px, 0) scale(${piece.k * zoom})`,
    maskImage: piece.mask,
  };
}
const step = computed(() => Math.round(progress.value));
const shrink = computed(() => Math.min(1, progress.value / 0.6));

function onScroll(): void {
  if (!section.value || !scroller.value) return;
  const room = section.value.offsetHeight - size.h;
  const along = (scroller.value.scrollTop - section.value.offsetTop) / room;
  const raw = Math.min(1, Math.max(0, along)) * (SHOWN.length - 1 + 0.45) - 0.15;
  const at = Math.min(SHOWN.length - 1, Math.max(0, raw));
  // We slow down in front of each venue, without ever quite stopping
  progress.value = at - (0.88 * Math.sin(2 * Math.PI * at)) / (2 * Math.PI);
}
function measure(): void {
  if (!scroller.value) return;
  Object.assign(size, { w: scroller.value.clientWidth, h: scroller.value.clientHeight });
  onScroll();
}

/* The name arrives hung up, rings, then picks up */
const up = ref(calm.value);
const ringing = ref(false);
let timers: number[] = [];
onMounted(() => {
  measure();
  scroller.value?.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure);
  if (calm.value) return;
  timers = [
    window.setTimeout(() => (ringing.value = true), 700),
    window.setTimeout(() => {
      ringing.value = false;
      up.value = true;
    }, 1500),
  ];
});
onUnmounted(() => {
  scroller.value?.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', measure);
  timers.forEach((timer) => window.clearTimeout(timer));
});
</script>

<template>
  <section v-if="calm" class="still">
    <h1><BrandWord /></h1>
    <p class="tag-line">{{ tr('Au bout du fil, un client.') }}</p>
    <img v-for="piece in SHOWN" :key="piece.say" :src="piece.src" :alt="piece.alt" />
  </section>
  <section v-else ref="section" class="line" :style="{ height: `${SHOWN.length * 110}vh` }">
    <div class="view">
      <img
        v-for="(piece, i) in WORLD"
        :key="i"
        :src="piece.src"
        :alt="piece.alt"
        :style="[place(piece), { zIndex: WORLD.length - i }]"
      />
      <div class="say" :style="{ '--shrink': shrink }">
        <h1><BrandWord :up="up" :ringing="ringing" /></h1>
        <p class="what" aria-hidden="true">
          <Transition name="roll"
            ><span :key="step">{{ SHOWN[step]?.say }}</span></Transition
          >
        </p>
      </div>
      <p class="tag-line" :style="{ opacity: 1 - progress * 9 }">
        {{ tr('Au bout du fil, un client.') }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.line,
.still {
  background: var(--call);
}

.view {
  position: sticky;
  top: 0;
  height: 100dvh;
  overflow: hidden;
}

.view > img {
  position: absolute;
  top: 0;
  left: 0;
  max-width: none;
  transform-origin: 0 0;
  will-change: transform;
}

/* The word is large at the opening, then becomes the start of a sentence */
.say {
  --big: min(50vw, 98dvh);
  --small: min(29vw, 54dvh);
  --w: calc(var(--big) + (var(--small) - var(--big)) * var(--shrink));
  position: absolute;
  z-index: 9;
  top: calc(6.4dvh + 1.4dvh * var(--shrink));
  left: clamp(22px, 3.6vw, 64px);
  display: flex;
  align-items: baseline;
  gap: calc(var(--w) * 0.07);
}

.say h1 {
  flex: none;
  width: var(--w);
  line-height: 0;
}

.say h1 :deep(svg) {
  display: inline-block;
}

.what {
  position: relative;
  font-size: calc(var(--small) * 0.239);
  font-weight: 555;
  line-height: 1;
  letter-spacing: -0.03em;
  white-space: nowrap;
}

.what span {
  display: inline-block;
}

.roll-enter-active {
  transition:
    transform 0.55s cubic-bezier(0.2, 1.25, 0.4, 1),
    opacity 0.2s;
}

.roll-leave-active {
  position: absolute;
  left: 0;
  transition:
    transform 0.3s ease-in,
    opacity 0.18s;
}

.roll-enter-from {
  opacity: 0;
  transform: translateY(0.7em);
}

.roll-leave-to {
  opacity: 0;
  transform: translateY(-0.6em);
}

.tag-line {
  position: absolute;
  z-index: 9;
  top: calc(6.4dvh + min(50vw, 98dvh) * 0.245);
  left: calc(clamp(22px, 3.6vw, 64px) + 0.3vw);
  font-size: clamp(20px, 2.35vw, 36px);
  font-weight: 520;
  letter-spacing: -0.02em;
}

@media (max-aspect-ratio: 13/10) {
  .say {
    --big: calc(100vw - 44px);
    --small: 62vw;
    top: calc(4dvh + 46px);
    flex-direction: column;
    gap: calc(var(--w) * 0.03);
  }

  .tag-line {
    top: calc(4dvh + 46px + (100vw - 44px) * 0.26);
    font-size: clamp(20px, 5.4vw, 36px);
  }
}

.still {
  padding: 6vh 4vw;
}

.still h1 {
  width: min(50vw, 700px);
}

.still .tag-line {
  position: static;
  margin: 24px 0 40px;
}

.still img {
  width: 100%;
  height: auto;
}
</style>
