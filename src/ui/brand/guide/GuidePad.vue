<script setup lang="ts">
/** Draw with the cord. A single stroke: it comes in from the left, and when you lift your finger it is over. */
import { onMounted, onUnmounted, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { CALM_QUERY, PHONE_QUERY, useMediaQuery } from '../../viewport';
import { ALLO, cord, cordKit, smooth, type Cord, type CordKit } from './cord';

const calm = useMediaQuery(CALM_QUERY);
const phone = useMediaQuery(PHONE_QUERY);
/** With a finger, we ask first: otherwise the panel would swallow the page scroll */
const touch = useMediaQuery('(pointer: coarse)');

const paper = ref<HTMLCanvasElement>();
const plug = ref<SVGSVGElement>();
/**
 * `idle`: not on screen yet; `word`: “allo” is being written; `empty`: your turn; `draw`: in progress; `done`: drawing
 * finished
 */
const state = ref<'idle' | 'word' | 'empty' | 'draw' | 'done'>('idle');
let context: CanvasRenderingContext2D;
let kit: CordKit;
let pen: Cord;
let ratio = 1;
let thick = 28;
let frame = 0;
let watcher: IntersectionObserver;

function clear(): void {
  cancelAnimationFrame(frame);
  context.clearRect(0, 0, paper.value!.width, paper.value!.height);
  pen = cord(context, thick * ratio, kit);
}
/** The plug at the end of the cord follows the hand */
function hold(x: number, y: number, angle: number): void {
  if (plug.value) plug.value.style.transform = `translate(${x}px, ${y}px) rotate(${angle}rad)`;
}
function write(): void {
  clear();
  state.value = 'word';
  const { clientWidth: w, clientHeight: h } = paper.value!;
  const scale = Math.min((w * (phone.value ? 1 : 0.72)) / 640, (h * 0.42) / 240);
  const path = smooth(ALLO)
    .map(([x, y]) => [(x - 255) * scale + w / 2, (y + 19) * scale + h * 0.6] as const)
    .filter(([x]) => x > -60 && x < w + 60);
  const draw = (point: readonly [number, number]) => pen.to(point[0] * ratio, point[1] * ratio);
  if (calm.value) {
    path.forEach(draw);
    pen.end();
    return;
  }
  const began = performance.now();
  let at = 0;
  const run = (now: number) => {
    const part = Math.min(1, (now - began) / 3400);
    const eased = part < 0.5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2;
    const until = Math.round(eased * path.length);
    for (; at < until; at++) draw(path[at]!);
    const [a, b] = [path[Math.max(0, at - 2)]!, path[Math.max(0, at - 1)]!];
    hold(b[0], b[1], Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (part < 1) frame = requestAnimationFrame(run);
    else pen.end();
  };
  frame = requestAnimationFrame(run);
}

/* ---- By hand: the plug is pulled as if by a string, so the stroke is always smooth -------------- */
let tip: [number, number] = [0, 0];
let way = 0;
function spot(event: PointerEvent): [number, number] {
  const area = paper.value!.getBoundingClientRect();
  return [event.clientX - area.left, event.clientY - area.top];
}
function onDown(event: PointerEvent): void {
  if (event.button || state.value === 'idle' || (touch.value && state.value === 'word')) return;
  paper.value!.setPointerCapture(event.pointerId);
  clear();
  state.value = 'draw';
  tip = spot(event);
  way = 0;
  for (let x = -40; x < tip[0]; x += 10) pen.to(x * ratio, tip[1] * ratio);
  hold(...tip, 0);
}
function onMove(event: PointerEvent): void {
  if (state.value !== 'draw') return;
  const slack = thick * 0.8;
  for (const one of event.getCoalescedEvents?.() ?? [event]) {
    const [x, y] = spot(one);
    const far = Math.hypot(x - tip[0], y - tip[1]);
    if (far <= slack) continue;
    way = Math.atan2(y - tip[1], x - tip[0]);
    tip = [tip[0] + Math.cos(way) * (far - slack), tip[1] + Math.sin(way) * (far - slack)];
    pen.to(tip[0] * ratio, tip[1] * ratio);
  }
  hold(...tip, way);
}
function onUp(): void {
  if (state.value !== 'draw') return;
  pen.end();
  if (pen.drawn() < 6) wipe();
  else state.value = 'done';
}
function wipe(): void {
  clear();
  state.value = 'empty';
}
function save(): void {
  const canvas = paper.value!;
  const copy = document.createElement('canvas');
  [copy.width, copy.height] = [canvas.width, canvas.height];
  const target = copy.getContext('2d')!;
  target.fillStyle = getComputedStyle(canvas.parentElement!).backgroundColor;
  target.fillRect(0, 0, copy.width, copy.height);
  target.drawImage(canvas, 0, 0);
  const link = document.createElement('a');
  link.href = copy.toDataURL('image/png');
  link.download = 'decroche.png';
  link.click();
}

let wide = 0;
function resize(): void {
  const canvas = paper.value!;
  // On phone, the address bar changes the height on every scroll: only the width counts
  if (canvas.clientWidth === wide) return;
  wide = canvas.clientWidth;
  ratio = Math.min(2, devicePixelRatio);
  thick = phone.value ? 14 : 29;
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  context = canvas.getContext('2d')!;
  kit = cordKit(thick * ratio);
  write();
}
onMounted(() => {
  watcher = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      watcher.disconnect();
      resize();
      window.addEventListener('resize', resize);
    },
    { threshold: 0.45 },
  );
  watcher.observe(paper.value!);
});
onUnmounted(() => {
  watcher.disconnect();
  cancelAnimationFrame(frame);
  window.removeEventListener('resize', resize);
});
</script>

<template>
  <div class="pad" :class="[state, { touch }]">
    <canvas
      ref="paper"
      role="img"
      :aria-label="tr('Le mot « allo » écrit d’un seul trait avec un fil de téléphone')"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    ></canvas>
    <svg ref="plug" class="plug" viewBox="0 -16 60 32" aria-hidden="true">
      <defs>
        <linearGradient id="guide-plug" x2="0" y2="1">
          <stop offset="0" stop-color="#23b64a" />
          <stop offset=".28" stop-color="#4ee06c" />
          <stop offset=".5" stop-color="#17a43c" />
          <stop offset="1" stop-color="#065a1c" />
        </linearGradient>
      </defs>
      <rect x="0" y="-10" width="34" height="20" rx="5" fill="url(#guide-plug)" />
      <rect x="32" y="-6.5" width="18" height="13" rx="4" fill="url(#guide-plug)" />
    </svg>
    <slot />
    <footer>
      <p>
        {{
          state === 'done'
            ? tr('Un seul trait. C’est tout le principe.')
            : tr('À toi : dessine un lieu sans lever le doigt.')
        }}
      </p>
      <button v-if="state === 'done'" type="button" class="btn primary" @click="save">
        {{ tr('Garder l’image') }}
      </button>
      <button
        v-if="state === 'done' || state === 'word'"
        type="button"
        class="btn primary"
        @click="wipe"
      >
        {{ touch && state === 'word' ? tr('Dessiner') : tr('Effacer') }}
      </button>
      <button v-else-if="state === 'empty'" type="button" class="btn primary" @click="write">
        {{ tr('Réécrire « allo »') }}
      </button>
    </footer>
  </div>
</template>

<style scoped>
.pad {
  position: relative;
  overflow: hidden;
  background: var(--call);
}

canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}

.touch.word canvas {
  touch-action: auto;
}

.plug {
  position: absolute;
  top: 0;
  left: 0;
  width: 60px;
  margin: -16px 0 0 -4px;
  opacity: 0;
  filter: drop-shadow(4px 5px 0 rgb(6 84 28 / 34%));
  transform-origin: 4px 16px;
  pointer-events: none;
}

:is(.word, .draw, .done) .plug {
  opacity: 1;
}

footer {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 26px 30px;
  pointer-events: none;
}

.draw footer {
  opacity: 0;
}

footer p {
  margin-right: auto;
  font-size: var(--fs-18);
  font-weight: 520;
}

.btn {
  min-height: 44px;
  padding: 0 20px;
  border-radius: 22px;
  pointer-events: auto;
}

@media (max-width: 860px) {
  .plug {
    width: 40px;
    margin: -11px 0 0 -3px;
    transform-origin: 3px 11px;
  }

  footer {
    flex-wrap: wrap;
    padding: 18px;
  }

  footer p {
    width: 100%;
    font-size: var(--fs-16);
  }
}
</style>
