<script setup lang="ts">
/**
 * La charte de Décroche, gardée dans le code : blanche et calme, verte seulement quand il y a quelqu'un au bout
 * du fil. Elle prend tout l'écran et défile dans sa propre zone. Les règles pour coder sont dans docs/design-notes.md.
 */
import { onMounted, provide, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { scrollMotion } from '../../scroll';
import BrandWord from '../BrandWord.vue';
import desk from './assets/app-desk.webp';
import phone from './assets/app-phone.webp';
import GuideDial from './GuideDial.vue';
import GuideGreen from './GuideGreen.vue';
import GuideLetters from './GuideLetters.vue';
import GuideLine from './GuideLine.vue';
import GuideObjects from './GuideObjects.vue';
import GuidePad from './GuidePad.vue';
import GuideSign from './GuideSign.vue';
import { SCROLLER } from './scroller';
import { ring, tone } from './sound';

const zone = ref<HTMLElement>();
provide(SCROLLER, zone);
/** Seule cette zone défile : elle prend le focus, pour que les flèches et la barre d'espace marchent tout de suite */
const focusZone = () => zone.value?.focus({ preventScroll: true });
onMounted(focusZone);

const PARTS = [
  { id: 'idea', name: tr('L’idée') },
  { id: 'sign', name: tr('Le signe') },
  { id: 'cord', name: tr('Le fil') },
  { id: 'green', name: tr('Le vert') },
  { id: 'letters', name: tr('Les lettres') },
  { id: 'things', name: tr('Les objets') },
  { id: 'inside', name: tr('L’appli') },
  { id: 'voice', name: tr('La voix') },
  { id: 'end', name: tr('Raccrocher') },
];

/** Le mot de la marque au milieu d'une phrase : elle ne se découpe pas au même endroit dans les deux langues */
const around = (text: string) => text.split('*') as [string, string];
const LINES = [
  around(tr('Le téléphone sonne : {word}.', { word: '*' })),
  around(tr('Un château hésite : {word}-le.', { word: '*' })),
];

const TALK = [
  [tr('Vous avez 1 tâche en retard.'), tr('Hélène attend ton appel depuis hier.')],
  [
    tr('Aucun résultat ne correspond à votre requête.'),
    tr('Personne avec ces mots. Enlève la ville ?'),
  ],
  [tr('Opération effectuée avec succès.'), tr('C’est noté. Au suivant.')],
  [tr('Toutes vos tâches ont été complétées.'), tr('Tu peux raccrocher.')],
];

const over = ref(false);
function hang(): void {
  over.value = !over.value;
  if (over.value) tone('#');
  else ring();
}
function toTop(): void {
  zone.value?.scrollTo({ top: 0, behavior: scrollMotion() });
  focusZone();
}
</script>

<template>
  <div ref="zone" class="scroll guide" tabindex="-1">
    <GuideDial :parts="PARTS" />
    <GuideLine />

    <section id="idea" class="idea">
      <p v-for="[before, after] in LINES" :key="before" class="line">
        {{ before }}<span class="word"><BrandWord /></span>{{ after }}
      </p>
      <div class="text">
        <p>
          {{
            tr(
              'Décrocher, c’est répondre au téléphone. C’est aussi obtenir ce qu’on voulait. Pour trouver des clients il faut faire les deux, dans cet ordre.',
            )
          }}
        </p>
        <p>
          {{
            tr(
              'Toute la marque tient dans ce mot : un combiné qu’on lève, un fil qu’on suit, et du vert quand on peut appeler.',
            )
          }}
        </p>
      </div>
    </section>

    <GuideSign id="sign" />

    <section id="cord" class="cord">
      <GuidePad class="paper"
        ><h2>{{ tr('Un seul trait, jamais coupé.') }}</h2></GuidePad
      >
      <ul class="list-plain">
        <li>
          {{
            tr(
              'Il entre par la gauche et sort à droite. Deux images posées côte à côte se prolongent toujours.',
            )
          }}
        </li>
        <li>
          {{
            tr(
              'Trois détails suffisent. Deux tours et une porte : c’est un château, pas besoin de fenêtres.',
            )
          }}
        </li>
        <li>
          {{
            tr(
              'Vert sur vert, avec la lumière en haut à gauche. Le fil n’a jamais d’autre couleur.',
            )
          }}
        </li>
      </ul>
    </section>

    <GuideGreen id="green" />
    <GuideLetters id="letters" />
    <GuideObjects id="things" />

    <section id="inside" class="inside">
      <header class="two">
        <h2>{{ tr('Dans l’appli, il ne reste que le bouton.') }}</h2>
        <p>
          {{
            tr(
              'La messagerie est blanche et ne parle que du client. Le vert n’apparaît que là où l’on peut appeler.',
            )
          }}
        </p>
      </header>
      <div class="shots">
        <img
          class="desk"
          :src="desk"
          :alt="tr('La liste des clients et la conversation avec l’un d’eux')"
        />
        <img
          class="phone"
          :src="phone"
          :alt="tr('Une conversation sur téléphone, avec le bouton vert pour appeler')"
        />
      </div>
      <RouterLink to="/clients" class="btn primary open">{{ tr('Ouvrir l’appli') }}</RouterLink>
    </section>

    <section id="voice" class="voice">
      <h2>{{ tr('On écrit comme on parle au téléphone.') }}</h2>
      <div class="talk">
        <template v-for="[they, we] in TALK" :key="they">
          <p class="them">{{ they }}</p>
          <p class="me">{{ we }}</p>
        </template>
      </div>
      <p class="muted">
        {{ tr('À gauche, ce que disent les autres logiciels. À droite, nous.') }}
      </p>
    </section>

    <section id="end" class="end">
      <button
        type="button"
        class="hang"
        :aria-label="over ? tr('Décrocher') : tr('Raccrocher')"
        @click="hang"
      >
        <BrandWord :up="!over" />
      </button>
      <Transition name="swap" mode="out-in">
        <p :key="String(over)">
          {{ over ? tr('À demain.') : tr('Appuie sur le mot pour raccrocher.') }}
        </p>
      </Transition>
      <Transition name="swap">
        <button v-if="over" type="button" class="btn primary again" @click="toTop">
          {{ tr('Revenir au début') }}
        </button>
      </Transition>
    </section>
  </div>
</template>

<style scoped>
.guide {
  --edge: clamp(22px, 5.3vw, 96px);
  overflow-x: hidden;
  font-size: var(--fs-18);
  line-height: 1.55;
}

/* Le focus y arrive par le sommaire, pas par la touche Tab : un contour autour de tout l'écran ne dirait rien */
.guide:focus,
.guide :deep(section:focus) {
  outline: none;
}

.guide :deep(h2) {
  font-size: clamp(36px, 5vw, 74px);
  font-weight: 650;
  line-height: 1.04;
  letter-spacing: -0.04em;
}

.guide :deep(section) {
  position: relative;
}

.guide :deep(:is(#sign, #green, #letters)) {
  scroll-margin-top: 10vh;
}

.guide :deep(.two) {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 40px clamp(32px, 6vw, 100px);
}

.guide :deep(.text) {
  display: grid;
  align-content: start;
  gap: 16px;
  max-width: 52ch;
}

.guide :deep(.swap-enter-active) {
  transition:
    opacity 0.25s,
    transform 0.4s var(--ease);
}

.guide :deep(.swap-leave-active) {
  transition: opacity 0.12s;
}

.guide :deep(.swap-enter-from) {
  opacity: 0;
  transform: translateY(12px);
}

.guide :deep(.swap-leave-to) {
  opacity: 0;
}

/* ---- L'idée ---- */
.idea {
  display: grid;
  gap: 0.12em;
  padding: 24vh var(--edge) 22vh;
}

.idea > .line {
  font-size: clamp(33px, 6.15vw, 104px);
  font-weight: 560;
  line-height: 1.24;
  letter-spacing: -0.04em;
}

.idea .word {
  display: inline-block;
  width: 4.18em;
  margin: 0 0.02em 0 0.08em;
  line-height: 0;
}

.idea .word :deep(svg) {
  display: inline-block;
}

.idea .word:hover :deep(.shake) {
  animation: guide-ring 0.09s 8 alternate linear;
}

@keyframes guide-ring {
  from {
    transform: rotate(-5deg) translateY(-3px);
  }

  to {
    transform: rotate(5deg) translateY(-3px);
  }
}

.idea .text {
  margin: 9vh 0 0 auto;
}

/* ---- Le fil ---- */
.cord {
  padding: 0 16px 22vh;
}

.paper {
  height: min(82vh, 760px);
  min-height: 520px;
  border-radius: 44px;
}

.paper h2 {
  position: absolute;
  top: 44px;
  left: calc(var(--edge) - 16px);
  max-width: 9ch;
  pointer-events: none;
}

.cord ul {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 60px;
  padding: 44px calc(var(--edge) - 16px) 0;
}

/* ---- L'appli ---- */
.inside {
  display: grid;
  justify-items: center;
  gap: 60px;
  padding: 22vh var(--edge) 0;
}

.inside header {
  align-items: end;
  width: 100%;
}

.inside header p {
  max-width: 44ch;
}

.shots {
  position: relative;
  width: min(100%, 1240px);
  padding: 0 10% 60px 0;
}

.desk {
  width: 100%;
  height: auto;
  border-radius: 20px;
  box-shadow:
    0 1px 2px rgb(18 36 26 / 12%),
    0 30px 80px rgb(18 36 26 / 18%);
}

.phone {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 21%;
  height: auto;
  border: max(4px, 0.42vw) solid var(--text);
  border-radius: clamp(18px, 2.6vw, 38px);
  background: var(--surface);
  box-shadow: 0 20px 50px rgb(18 36 26 / 28%);
}

.open {
  min-height: 56px;
  padding: 0 30px;
  border-radius: 28px;
  font-size: var(--fs-18);
}

/* ---- La voix ---- */
.voice {
  display: grid;
  justify-items: center;
  padding: 24vh var(--edge);
  text-align: center;
}

.talk {
  display: grid;
  gap: 8px;
  width: 100%;
  max-width: 800px;
  margin: 70px 0 40px;
  font-size: clamp(18px, 1.9vw, 25px);
  line-height: 1.4;
  letter-spacing: -0.015em;
  text-align: left;
}

.talk p {
  max-width: 94%;
  padding: 0.6em 1.05em;
  border-radius: 1.3em;
}

.talk .them {
  border-bottom-left-radius: 0.35em;
  color: var(--muted);
}

/* Ici la bulle parle au nom de la marque : verte, et non menthe comme dans l'application */
.talk .me {
  margin-bottom: 18px;
  border-bottom-right-radius: 0.35em;
  background: var(--call);
  color: var(--on-call);
  font-weight: 550;
}

/* ---- Raccrocher ---- */
.end {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 5vh;
  height: 100dvh;
  background: var(--call);
}

.hang {
  width: min(82vw, 1300px);
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}

.end p {
  font-size: clamp(20px, 2.2vw, 32px);
  font-weight: 520;
  letter-spacing: -0.02em;
}

.again {
  position: absolute;
  bottom: 34px;
  left: 50%;
  min-height: 44px;
  border-radius: 22px;
  translate: -50%;
}

@media (max-width: 860px) {
  .guide {
    font-size: var(--fs-16);
  }

  .guide :deep(.two) {
    grid-template-columns: 1fr;
  }

  .idea {
    padding: 16vh var(--edge) 14vh;
  }

  .cord {
    padding-bottom: 16vh;
  }

  .paper {
    height: 66vh;
    min-height: 460px;
    border-radius: 32px;
  }

  .paper h2 {
    top: 28px;
  }

  .cord ul {
    grid-template-columns: 1fr;
    gap: 34px;
  }

  .inside {
    padding-top: 14vh;
  }

  /* L'ordinateur sort de l'écran par la droite, le téléphone passe devant */
  .shots {
    width: 100vw;
    margin-inline: calc(50% - 50vw);
    padding: 0 0 46px 20px;
    overflow-x: clip;
  }

  .desk {
    width: 190vw;
    max-width: none;
  }

  .phone {
    right: 20px;
    width: 53vw;
    border-width: 5px;
    border-radius: 26px;
  }
}
</style>
