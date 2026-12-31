<script setup lang="ts">
/** Ce qui sort de l'application : une affiche, une notification, une carte, un mot de remerciement */
import { tr } from '../../../shared/i18n';
import BrandMark from '../BrandMark.vue';
import BrandWord from '../BrandWord.vue';
import bow from './assets/bow.webp';
import castle from './assets/castle.webp';
import hand from './assets/hand.webp';
</script>

<template>
  <section class="things">
    <article class="poster" :style="{ backgroundImage: `url(${hand})` }">
      <p>{{ tr('Allô ?') }}</p>
      <BrandWord />
    </article>
    <article class="phone">
      <div :style="{ backgroundImage: `url(${castle})` }">
        <p class="day">{{ tr('Mercredi 23 décembre') }}</p>
        <p class="hour">14:30</p>
        <div class="push">
          <span class="icon"><BrandMark :size="24" /></span>
          <p><b>Château de Mirebelle</b>{{ tr('Hélène attend ton appel.') }}</p>
        </div>
      </div>
    </article>
    <div class="column">
      <article class="visit">
        <p class="number">06 39 98 41 07</p>
        <p>
          Camille Renaud<br /><span class="muted">{{ tr('Appelle quand tu veux.') }}</span>
        </p>
        <BrandWord />
      </article>
      <article class="thanks" :style="{ backgroundImage: `url(${bow})` }">
        <p>{{ tr('Merci d’avoir décroché.') }}</p>
      </article>
    </div>
  </section>
</template>

<style scoped>
.things {
  display: grid;
  grid-template-columns: 1.2fr 0.84fr 1.2fr;
  align-items: center;
  gap: clamp(20px, 3.4vw, 60px);
  padding: 110px var(--edge);
  background: var(--face);
}

.things > * {
  min-width: 0;
  container-type: inline-size;
}

article {
  background-position: center;
  background-size: cover;
}

.poster {
  position: relative;
  aspect-ratio: 2 / 3;
  box-shadow: 0 30px 60px -18px rgb(18 36 26 / 34%);
}

.poster p {
  padding: 6cqw 8cqw;
  font-size: 17cqw;
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.045em;
}

.poster :deep(.brand-word) {
  position: absolute;
  bottom: 5cqw;
  left: 8cqw;
  width: 26cqw;
}

.phone {
  padding: 3.2%;
  border-radius: 15% / 7.2%;
  background: var(--text);
  box-shadow: 0 40px 70px -20px rgb(18 36 26 / 46%);
}

.phone > div {
  position: relative;
  aspect-ratio: 9 / 19;
  overflow: hidden;
  border-radius: 12.4% / 5.9%;
  background-color: var(--call);
  background-position: 50% 54%;
  background-repeat: no-repeat;
  background-size: 138% auto;
  text-align: center;
}

.day {
  padding-top: 21cqw;
  font-size: 5.6cqw;
  font-weight: 600;
}

.hour {
  font-size: 29cqw;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.05em;
}

.push {
  position: absolute;
  inset: auto 3.4cqw 9cqw;
  display: flex;
  align-items: center;
  gap: 3.4cqw;
  padding: 3.6cqw;
  border-radius: 7cqw;
  background: rgb(255 255 255 / 94%);
  font-size: max(11.5px, 4.5cqw);
  line-height: 1.35;
  text-align: left;
}

.push b {
  display: block;
  font-weight: 650;
}

.icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 14.5cqw;
  height: 14.5cqw;
  border-radius: 3.6cqw;
  background: var(--call);
}

.icon :deep(svg) {
  width: 7cqw;
  height: auto;
}

.column {
  display: grid;
  gap: clamp(20px, 3.4vw, 60px);
}

.visit {
  position: relative;
  aspect-ratio: 85 / 55;
  padding: 6cqw 7cqw;
  background: var(--surface);
  box-shadow: 0 20px 40px -14px rgb(18 36 26 / 30%);
  font-size: 4.2cqw;
  line-height: 1.45;
}

.number {
  margin-bottom: 7cqw;
  font-size: 12.1cqw;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.04em;
  white-space: nowrap;
}

.visit :deep(.brand-word) {
  position: absolute;
  right: 7cqw;
  bottom: 7cqw;
  width: 27cqw;
}

.thanks {
  aspect-ratio: 1;
  box-shadow: 0 20px 40px -14px rgb(18 36 26 / 30%);
}

.thanks p {
  padding: 7cqw;
  font-size: 7.4cqw;
  font-weight: 600;
  letter-spacing: -0.035em;
}

@media (max-width: 860px) {
  .things {
    grid-template-columns: 1fr;
    gap: 44px;
    padding: 60px 34px;
  }

  .phone {
    width: 74%;
    margin: 0 auto;
  }
}
</style>
