<script setup lang="ts">
/**
 * Décroche's style guide, kept in the code: white and calm, green only when there is someone on the other end of the
 * line. It takes the whole screen and scrolls in its own area. The coding rules are in docs/design-notes.md.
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
/** Only this area scrolls: it takes focus, so that the arrow keys and space bar work right away */
const focusZone = () => zone.value?.focus({ preventScroll: true });
onMounted(focusZone);

const PARTS = [
  { id: 'idea', name: tr('The idea') },
  { id: 'sign', name: tr('The mark') },
  { id: 'cord', name: tr('The cord') },
  { id: 'green', name: tr('The green') },
  { id: 'letters', name: tr('The type') },
  { id: 'things', name: tr('The objects') },
  { id: 'inside', name: tr('The app') },
  { id: 'voice', name: tr('The voice') },
  { id: 'end', name: tr('Hang up') },
];

/** The brand word in the middle of a sentence: it does not split at the same spot in both languages */
const around = (text: string) => text.split('*') as [string, string];
const LINES = [
  around(tr('The phone rings: {word}.', { word: '*' })),
  around(tr('A château hesitates: {word} it.', { word: '*' })),
];

const TALK = [
  [tr('You have 1 overdue task.'), tr('Hélène has been waiting for your call since yesterday.')],
  [tr('No results match your query.'), tr('Nobody with those words. Drop the city?')],
  [tr('Operation completed successfully.'), tr('Noted. Next one.')],
  [tr('All your tasks have been completed.'), tr('You can hang up.')],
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
              'In French, décrocher means picking up the phone. It also means landing what you were after. To find clients you need both, in that order.',
            )
          }}
        </p>
        <p>
          {{
            tr(
              'The whole brand fits in that word: a handset you lift, a cord you follow, and green when you can call.',
            )
          }}
        </p>
      </div>
    </section>

    <GuideSign id="sign" />

    <section id="cord" class="cord">
      <GuidePad class="paper"
        ><h2>{{ tr('One line, never cut.') }}</h2></GuidePad
      >
      <ul class="list-plain">
        <li>
          {{
            tr(
              'It comes in from the left and leaves on the right. Two pictures side by side always join up.',
            )
          }}
        </li>
        <li>
          {{
            tr(
              'Three details are enough. Two towers and a door: it’s a château, no need for windows.',
            )
          }}
        </li>
        <li>
          {{ tr('Green on green, lit from the top left. The cord is never any other colour.') }}
        </li>
      </ul>
    </section>

    <GuideGreen id="green" />
    <GuideLetters id="letters" />
    <GuideObjects id="things" />

    <section id="inside" class="inside">
      <header class="two">
        <h2>{{ tr('In the app, only the button is left.') }}</h2>
        <p>
          {{
            tr(
              'The inbox is white and only talks about the client. Green only shows up where you can call.',
            )
          }}
        </p>
      </header>
      <div class="shots">
        <img
          class="desk"
          :src="desk"
          :alt="tr('The client list and the conversation with one of them')"
        />
        <img
          class="phone"
          :src="phone"
          :alt="tr('A conversation on a phone, with the green button to call')"
        />
      </div>
      <RouterLink to="/clients" class="btn primary open">{{ tr('Open the app') }}</RouterLink>
    </section>

    <section id="voice" class="voice">
      <h2>{{ tr('We write the way we talk on the phone.') }}</h2>
      <div class="talk">
        <template v-for="[they, we] in TALK" :key="they">
          <p class="them">{{ they }}</p>
          <p class="me">{{ we }}</p>
        </template>
      </div>
      <p class="muted">
        {{ tr('On the left, what other software says. On the right, us.') }}
      </p>
    </section>

    <section id="end" class="end">
      <button
        type="button"
        class="hang"
        :aria-label="over ? tr('Pick up') : tr('Hang up')"
        @click="hang"
      >
        <BrandWord :up="!over" />
      </button>
      <Transition name="swap" mode="out-in">
        <p :key="String(over)">
          {{ over ? tr('See you tomorrow.') : tr('Press the word to hang up.') }}
        </p>
      </Transition>
      <Transition name="swap">
        <button v-if="over" type="button" class="btn primary again" @click="toTop">
          {{ tr('Back to the start') }}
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

/*
 * Focus gets there through the table of contents, not the Tab key: an outline around the whole screen would say nothing
 */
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

/* ---- The idea --- */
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

/* ---- The line --- */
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

/* ---- The app ---- */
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

/* ---- The voice --- */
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

/* Here the bubble speaks in the brand's name: green, not mint as in the app */
.talk .me {
  margin-bottom: 18px;
  border-bottom-right-radius: 0.35em;
  background: var(--call);
  color: var(--on-call);
  font-weight: 550;
}

/* ---- Hang up ------- */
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

  /* The computer leaves the screen to the right, the phone moves to the front */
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
