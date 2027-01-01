<script setup lang="ts">
/**
 * The sign: the title is the control, the handset is put down, rings and lifts. Then its rules, and a way to take it
 * with you.
 */
import { onUnmounted, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import BrandMark from '../BrandMark.vue';
import BrandWord from '../BrandWord.vue';
import Handset from '../Handset.vue';
import { CUP, CUP_TURN, HANDLE, HANDLE_STROKE, LETTER_E, LIFT_ATTR, STROKE } from '../word';
import { downloadSvg } from './download';
import { ring } from './sound';

const POSES = [
  { key: 'down', text: tr('Resting, it’s a telephone.') },
  { key: 'ring', text: tr('It rings, someone is calling.') },
  { key: 'up', text: tr('Off the hook, it’s an accent.') },
] as const;
const pose = ref<(typeof POSES)[number]['key']>('up');
let rest = 0;
function take(key: typeof pose.value): void {
  window.clearTimeout(rest);
  pose.value = key;
  if (key !== 'ring') return;
  ring();
  rest = window.setTimeout(() => (pose.value = 'up'), 1300);
}
onUnmounted(() => window.clearTimeout(rest));

const GROUNDS = [
  { name: tr('Green'), bg: 'var(--call)', ink: 'var(--text)' },
  { name: tr('White'), bg: 'var(--surface)', ink: 'var(--text)' },
  { name: tr('Ink'), bg: 'var(--primary)', ink: 'var(--on-primary)' },
];
const ground = ref(GROUNDS[0]!);

/** Copies without animation, for export */
const files = ref<HTMLElement>();
const save = (selector: string, name: string) =>
  downloadSvg(files.value?.querySelector<SVGSVGElement>(selector), name);
</script>

<template>
  <section class="sign">
    <div class="two">
      <h2>
        <button
          v-for="item in POSES"
          :key="item.key"
          type="button"
          :aria-pressed="pose === item.key"
          @click="take(item.key)"
        >
          {{ item.text }}
        </button>
      </h2>
      <button
        type="button"
        class="stage"
        :style="{ background: ground.bg, color: ground.ink }"
        :aria-label="tr('Lift or rest the handset')"
        @click="take(pose === 'up' ? 'down' : 'ring')"
      >
        <BrandMark :size="300" :up="pose === 'up'" :ringing="pose === 'ring'" />
      </button>
    </div>
    <div class="wide" :style="{ background: ground.bg, color: ground.ink }">
      <BrandWord :up="pose === 'up'" :ringing="pose === 'ring'" />
    </div>

    <div class="tools">
      <div class="grounds" role="group" :aria-label="tr('Background')">
        <button
          v-for="item in GROUNDS"
          :key="item.name"
          type="button"
          :aria-pressed="ground === item"
          @click="ground = item"
        >
          <i :style="{ background: item.bg }"></i>{{ item.name }}
        </button>
      </div>
      <button type="button" class="btn" @click="save('.brand-mark', 'decroche-signe')">
        {{ tr('Mark as SVG') }}
      </button>
      <button type="button" class="btn" @click="save('.brand-word', 'decroche-mot')">
        {{ tr('Word as SVG') }}
      </button>
      <div ref="files" class="sr-only" aria-hidden="true">
        <BrandMark still /><BrandWord still />
      </div>
    </div>

    <div class="notes">
      <figure>
        <svg viewBox="-96 -48 192 196" aria-hidden="true">
          <g
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            opacity=".16"
          >
            <path :d="LETTER_E" :stroke-width="STROKE" />
            <path :d="HANDLE" :stroke-width="HANDLE_STROKE" stroke-linecap="butt" />
          </g>
          <rect
            v-for="side in [-1, 1]"
            :key="side"
            v-bind="CUP"
            fill="currentColor"
            opacity=".16"
            :transform="`rotate(${side * CUP_TURN} 0 50)`"
          />
          <g fill="none" stroke="currentColor" stroke-width="1.1">
            <circle cx="0" cy="50" r="43" />
            <circle cx="0" cy="50" r="83" />
            <path d="M0 50L-36.4 -24.6M0 50L36.4 -24.6" stroke-dasharray="3 3" />
          </g>
          <circle cx="0" cy="50" r="3.4" fill="currentColor" />
        </svg>
        <figcaption>
          {{
            tr(
              'The handset and the letter turn around the same centre. That’s why it rests so well.',
            )
          }}
        </figcaption>
      </figure>
      <figure>
        <svg viewBox="-110 -96 220 236" aria-hidden="true">
          <rect x="-87" y="-92" width="182" height="228" rx="26" fill="var(--sunken)" />
          <rect x="-56" y="-61" width="120" height="166" fill="var(--surface)" />
          <g fill="var(--call)">
            <rect x="-87" y="37" width="31" height="26" rx="9" />
            <rect x="64" y="-61" width="31" height="26" rx="9" />
            <rect x="27" y="-92" width="26" height="31" rx="9" />
            <rect x="-13" y="105" width="26" height="31" rx="9" />
          </g>
          <path
            :d="LETTER_E"
            fill="none"
            stroke="currentColor"
            :stroke-width="STROKE"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <g :transform="LIFT_ATTR">
            <path :d="HANDLE" fill="none" stroke="currentColor" :stroke-width="HANDLE_STROKE" />
            <rect
              v-for="side in [-1, 1]"
              :key="side"
              v-bind="CUP"
              fill="currentColor"
              :transform="`rotate(${side * CUP_TURN} 0 50)`"
            />
          </g>
        </svg>
        <figcaption>
          {{ tr('Around it, leave the length of an earpiece. Nothing enters that space.') }}
        </figcaption>
      </figure>
      <figure>
        <div class="sizes">
          <BrandMark :size="104" /><BrandMark :size="54" /><BrandMark :size="28" /><Handset
            :size="22"
          /><Handset :size="16" />
        </div>
        <figcaption>
          {{ tr('Under 24 pixels the letter goes. The handset stays, drawn thicker.') }}
        </figcaption>
      </figure>
    </div>
  </section>
</template>

<style scoped>
.sign {
  padding: 0 var(--edge);
}

.two {
  align-items: center;
}

h2 {
  display: grid;
  gap: 0.32em;
  font-size: clamp(32px, 4.5vw, 70px);
}

h2 button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  letter-spacing: inherit;
  text-align: left;
  cursor: pointer;
  transition: color 0.25s;
}

h2 button:hover,
h2 button[aria-pressed='true'] {
  color: var(--text);
}

.stage,
.wide {
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 44px;
  box-shadow: inset 0 0 0 1px rgb(18 36 26 / 8%);
  transition:
    background-color 0.3s,
    color 0.3s;
}

.stage {
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  cursor: pointer;
}

.stage :deep(svg) {
  width: 46%;
  height: auto;
}

.wide {
  margin-top: 24px;
  padding: clamp(50px, 8vw, 130px) 12%;
}

.tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 22px 0;
}

.grounds {
  display: flex;
  gap: 6px;
  margin-right: auto;
}

.grounds button {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 0 18px 0 12px;
  border: 0;
  border-radius: 22px;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 550;
  cursor: pointer;
}

.grounds button[aria-pressed='true'] {
  background: var(--sunken);
}

.grounds i {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgb(18 36 26 / 16%);
}

.notes {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 60px;
  padding: 90px 0 24vh;
}

figure {
  display: grid;
  grid-template-rows: 240px auto;
  gap: 22px;
}

figure > svg {
  height: 240px;
}

figcaption {
  max-width: 36ch;
}

.sizes {
  display: flex;
  align-items: flex-end;
  gap: 26px;
  height: 230px;
  padding-bottom: 38px;
}

@media (max-width: 860px) {
  .stage,
  .wide {
    border-radius: 32px;
  }

  .grounds {
    width: 100%;
  }

  .notes {
    grid-template-columns: 1fr;
    gap: 34px;
    padding: 50px 0 16vh;
  }

  figure {
    grid-template-rows: auto;
  }

  figure > svg,
  .sizes {
    height: 190px;
  }
}
</style>
