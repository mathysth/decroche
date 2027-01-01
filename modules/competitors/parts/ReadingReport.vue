<script setup>
/** Where the texts of the page come from: facts read on the web and pages of its website, to check before quoting */
import { ago, t } from 'decroche';

import { hostOf } from '../competitors.js';

defineProps({ competitor: Object });

/** “privateaser.com/pricing” */
const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
</script>

<template>
  <p v-if="competitor.webFailed" class="muted">
    {{ t('The web search for reviews failed: only their website was read.') }}
  </p>
  <ul v-if="competitor.signals?.length" class="list-plain">
    <li v-for="signal in competitor.signals" :key="signal.fact">
      {{ signal.fact }}
      <Link :to="signal.url" class="link muted small">{{
        signal.own ? t('according to their own website') : hostOf(signal.url)
      }}</Link>
    </li>
  </ul>
  <p v-else-if="!competitor.webFailed" class="muted">
    {{ t('I found no reviews or testimonials about them.') }}
  </p>
  <p class="muted small">
    {{ t('Pages read {ago}:', { ago: ago(competitor.readAt) }) }}
    <template v-for="(url, index) in competitor.pages" :key="url"
      >{{ index ? ', ' : '' }}<Link :to="url" class="link">{{ shortUrl(url) }}</Link></template
    >. {{ t('Check the prices before you quote them.') }}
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
