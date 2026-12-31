<script setup>
/** D'où viennent les textes de la fiche : les faits lus sur le web et les pages de son site, à vérifier avant de citer */
import { ago, t } from 'decroche';

import { hostOf } from '../competitors.js';

defineProps({ competitor: Object });

/** « privateaser.com/tarifs » */
const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
</script>

<template>
  <p v-if="competitor.webFailed" class="muted">
    {{ t('La recherche d’avis sur le web a échoué : seul son site a été lu.') }}
  </p>
  <ul v-if="competitor.signals?.length" class="list-plain">
    <li v-for="signal in competitor.signals" :key="signal.fact">
      {{ signal.fact }}
      <Link :to="signal.url" class="link muted small">{{
        signal.own ? t('selon son propre site') : hostOf(signal.url)
      }}</Link>
    </li>
  </ul>
  <p v-else-if="!competitor.webFailed" class="muted">
    {{ t('Je n’ai trouvé ni avis ni témoignage sur lui.') }}
  </p>
  <p class="muted small">
    {{ t('Pages lues {ago} :', { ago: ago(competitor.readAt) }) }}
    <template v-for="(url, index) in competitor.pages" :key="url"
      >{{ index ? ', ' : '' }}<Link :to="url" class="link">{{ shortUrl(url) }}</Link></template
    >. {{ t('Vérifie les prix avant de les citer.') }}
  </p>
</template>

<style scoped>
li {
  padding: 9px 0;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

li,
p {
  overflow-wrap: anywhere;
}

p {
  margin: var(--s2) 0;
}
</style>
