<script setup lang="ts">
/** Green: a single button per screen. We prove it with a game, then give the six colors and their contrast. */
import { computed, onUnmounted, ref } from 'vue';

import { formatter } from '../../../shared/base';

import { currentLocale, tr } from '../../../shared/i18n';
import { copyText } from '../../feedback';
import Handset from '../Handset.vue';
import { ring } from './sound';

const CELLS = 24;
const live = ref(9);
const seconds = ref<number | null>(null);
let since = performance.now();
let shift = 0;
function found(): void {
  seconds.value = (performance.now() - since) / 1000;
  ring();
  window.clearTimeout(shift);
  shift = window.setTimeout(() => {
    live.value = (live.value + 5 + Math.floor(Math.random() * (CELLS - 9))) % CELLS;
    since = performance.now();
  }, 1150);
}
onUnmounted(() => window.clearTimeout(shift));

const fmt = formatter(currentLocale());
const score = computed(() => {
  if (seconds.value === null) return '';
  // Too long: they were reading the page, not the buttons
  if (seconds.value > 8) return tr('Trouvé.');
  const time = fmt.number(seconds.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return seconds.value < 1.95
    ? tr('Trouvé en {time} seconde.', { time })
    : tr('Trouvé en {time} secondes.', { time });
});

const COLORS = [
  { name: tr('Vert'), hex: '#3ED052', use: tr('On peut appeler') },
  { name: tr('Forêt'), hex: '#0A3314', use: tr('Le texte sur le vert') },
  { name: tr('Encre'), hex: '#12241A', use: tr('Le texte, les boutons') },
  { name: tr('Brume'), hex: '#F1F5F2', use: tr('Ce qu’on reçoit') },
  { name: tr('Menthe'), hex: '#DCF6DF', use: tr('Ce qu’on envoie') },
  { name: tr('Brique'), hex: '#C4351C', use: tr('En retard') },
];
const copy = (hex: string) => copyText(hex, tr('{value} copié', { value: hex }));
</script>

<template>
  <section class="green">
    <div class="two">
      <div>
        <h2>{{ tr('Vert, tu peux appeler.') }}</h2>
        <p class="lead">
          {{
            tr(
              'Un seul bouton vert par écran. On n’a pas besoin de lire pour savoir où appuyer. Essaie.',
            )
          }}
        </p>
        <p class="score" role="status">{{ score }}</p>
      </div>
      <div class="grid">
        <!-- It changes place through its order, without being recreated: with the keyboard, it keeps focus -->
        <button type="button" :style="{ order: live }" :aria-label="tr('Appeler')" @click="found">
          <Handset :size="34" />
        </button>
        <span
          v-for="i in CELLS - 1"
          :key="i"
          :style="{ order: i > live ? i : i - 1 }"
          aria-hidden="true"
          ><Handset :size="34"
        /></span>
      </div>
    </div>

    <ul class="cups list-plain">
      <li v-for="color in COLORS" :key="color.hex">
        <button
          type="button"
          :style="{ background: color.hex }"
          :aria-label="tr('Copier {value}', { value: color.hex })"
          @click="copy(color.hex)"
        ></button>
        <b>{{ color.name }}</b><span>{{ color.hex }}</span
        ><span class="muted">{{ color.use }}</span>
      </li>
    </ul>

    <div class="pair">
      <figure>
        <span class="sample"><Handset :size="24" />06 39 98 10 24</span>
        <figcaption>{{ tr('Forêt sur vert, 7 pour 1. Lisible en plein soleil.') }}</figcaption>
      </figure>
      <figure>
        <span class="sample white"><Handset :size="24" />06 39 98 10 24</span>
        <figcaption>{{ tr('Blanc sur vert, 2 pour 1. Jamais.') }}</figcaption>
      </figure>
    </div>
  </section>
</template>

<style scoped>
.green {
  padding: 0 var(--edge) 24vh;
}

.two {
  align-items: center;
}

.lead {
  max-width: 40ch;
  margin-top: 26px;
}

.score {
  min-height: 1.6em;
  margin-top: 18px;
  font-weight: 600;
}

.grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: clamp(8px, 1.1vw, 18px);
}

.grid > * {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--sunken);
  color: var(--line-strong);
}

.grid button {
  background: var(--call);
  color: var(--on-call);
  cursor: pointer;
}

.grid button:hover :deep(.lift) {
  animation: handset-ring 0.1s 6 alternate linear;
}

.cups {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 24px;
  padding: 110px 0 0;
}

.cups li {
  display: grid;
  font-size: var(--fs-15);
  line-height: 1.45;
}

.cups button {
  width: 100%;
  aspect-ratio: 31 / 26;
  margin-bottom: 14px;
  padding: 0;
  border: 0;
  border-radius: 29% / 34.6%;
  box-shadow: inset 0 0 0 1px rgb(18 36 26 / 7%);
  cursor: pointer;
  transition: transform 0.25s var(--ease);
}

.cups button:hover {
  transform: rotate(-6deg);
}

.cups b {
  font-size: var(--fs-18);
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  padding-top: 90px;
}

figure {
  display: grid;
  justify-items: start;
  gap: 18px;
}

.sample {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  min-height: 76px;
  padding: 0 38px 0 32px;
  border-radius: 38px;
  background: var(--call);
  color: var(--on-call);
  font-size: clamp(22px, 2.5vw, 34px);
  font-weight: 600;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.sample.white {
  color: var(--surface);
}

@media (max-width: 860px) {
  .green {
    padding-bottom: 16vh;
  }

  .cups {
    grid-template-columns: repeat(3, 1fr);
    gap: 26px 18px;
    padding-top: 70px;
  }

  .pair {
    grid-template-columns: 1fr;
    padding-top: 60px;
  }
}
</style>
