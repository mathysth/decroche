<script setup lang="ts">
/** Les lettres : un numéro qui défile en grand, puis la police et ses trois graisses */
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { tone } from './sound';

/** Numéros réservés à la fiction par l'Arcep : ils n'appartiennent à personne */
const BOOK = [
  { name: 'Château de Mirebelle', phone: '06 39 98 10 24' },
  { name: 'Péniche Alma', phone: '06 39 98 47 03' },
  { name: 'Villa Mirabel', phone: '05 36 49 82 61' },
  { name: 'Halle aux Grains', phone: '05 36 49 17 95' },
];
const at = ref(0);
const entry = computed(() => BOOK[at.value]!);
function next(): void {
  at.value = (at.value + 1) % BOOK.length;
  tone(entry.value.phone.at(-1)!);
}
</script>

<template>
  <section class="letters">
    <div class="roll" role="img" :aria-label="entry.phone">
      <span
        v-for="(char, i) in entry.phone"
        :key="i"
        :class="{ gap: char === ' ' }"
        aria-hidden="true"
        ><i
          v-if="char !== ' '"
          :style="{ transform: `translateY(${-Number(char)}em)`, transitionDelay: `${i * 28}ms` }"
          ><template v-for="n in 10" :key="n">{{ n - 1 }}<br /></template></i
      ></span>
    </div>
    <div class="who">
      <Transition name="swap" mode="out-in"
        ><p :key="entry.name">{{ entry.name }}</p></Transition
      >
      <button type="button" class="btn primary lg" @click="next">{{ tr('Au suivant') }}</button>
    </div>

    <div class="two">
      <h2>{{ tr('Un numéro se lit d’un coup d’œil.') }}</h2>
      <div class="text">
        <p>
          {{
            tr(
              'Une seule famille, Onest. Ses chiffres sont ronds et tous différents : un 6 ne passe pas pour un 8, même au bord d’une route.',
            )
          }}
        </p>
        <dl>
          <div>
            <dt class="name">Château de Mirebelle</dt>
            <dd>{{ tr('Le nom, graisse 650') }}</dd>
          </div>
          <div>
            <dt class="phone">06 39 98 10 24</dt>
            <dd>{{ tr('Le numéro, graisse 600') }}</dd>
          </div>
          <div>
            <dt>{{ tr('Rappelle après 14 h, elle est en visite.') }}</dt>
            <dd>{{ tr('Le texte, graisse 400') }}</dd>
          </div>
        </dl>
      </div>
    </div>
  </section>
</template>

<style scoped>
.letters {
  padding: 0 var(--edge) 24vh;
}

.roll {
  display: flex;
  height: 1em;
  margin: 0 -0.03em;
  overflow: hidden;
  font-size: calc((100vw - 2 * var(--edge)) / 7.62);
  font-weight: 600;
  line-height: 1;
}

.roll > span {
  width: 0.64em;
  text-align: center;
}

.roll > .gap {
  width: 0.3em;
}

.roll i {
  display: block;
  font-style: normal;
  transition: transform 0.75s cubic-bezier(0.25, 1.12, 0.4, 1);
}

.who {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 26px 0 16vh;
  font-size: clamp(20px, 2.2vw, 32px);
  font-weight: 550;
  letter-spacing: -0.02em;
}

.who .btn {
  border-radius: 24px;
  letter-spacing: 0;
}

dl {
  margin-top: 26px;
}

dl div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 0;
  border-top: 1px solid var(--line);
}

dd {
  flex: none;
  color: var(--muted);
  font-size: var(--fs-14);
}

.name {
  font-size: var(--fs-32);
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: -0.03em;
}

.phone {
  font-size: var(--fs-24);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
}

@media (max-width: 860px) {
  .letters {
    padding-bottom: 16vh;
  }

  .who {
    margin-bottom: 9vh;
  }

  dl div {
    flex-direction: column;
    gap: 2px;
  }
}
</style>
