<script setup lang="ts">
/** D'où viennent les textes de la fiche : les faits lus sur le web et les pages de son site, à vérifier avant de citer */
import { ago, hostOf, safeUrl, tr } from '../../../sdk/ui';
import type { CompetitorAnalysis } from '../shared/competitors';

defineProps<{ analysis: CompetitorAnalysis; at: string }>();

/** « privateaser.com/tarifs » */
const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
</script>

<template>
  <p v-if="analysis.webFailed" class="muted">
    {{ tr('La recherche d’avis sur le web a échoué : seul son site a été lu.') }}
  </p>
  <ul v-if="analysis.signals.length" class="list-plain">
    <li v-for="signal in analysis.signals" :key="signal.fact">
      {{ signal.fact }}
      <a
        :href="safeUrl(signal.url) ?? undefined"
        target="_blank"
        rel="noopener noreferrer"
        class="link muted small"
        >{{ signal.own ? tr('selon son propre site') : hostOf(signal.url) }}</a
      >
    </li>
  </ul>
  <p v-else-if="!analysis.webFailed" class="muted">
    {{ tr('Je n’ai trouvé ni avis ni témoignage sur lui.') }}
  </p>
  <p class="muted small">
    {{ tr('Pages lues {ago} :', { ago: ago(at) }) }}
    <template v-for="(url, index) in analysis.pages" :key="url"
      >{{ index ? ', ' : ''
      }}<a
        :href="safeUrl(url) ?? undefined"
        target="_blank"
        rel="noopener noreferrer"
        class="link"
        >{{ shortUrl(url) }}</a
      ></template
    >. {{ tr('Vérifie les prix avant de les citer.') }}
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
