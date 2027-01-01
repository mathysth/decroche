<script setup lang="ts">
/** “What I checked”: its site and the business in the register. The phone and email are reported next to them. */
import { computed } from 'vue';

import { Fold } from '../../../../sdk/components';
import { hostOf, tr, trServer } from '../../../../sdk/ui';

import type { DiscoveryItem } from '../../shared/types';
import { textFact } from './candidate';
import { companyLine, websiteLine } from './checks';
import Facts from './Facts.vue';
import ToneMark from './ToneMark.vue';

const props = defineProps<{ item: DiscoveryItem; busy: boolean }>();
const emit = defineEmits<{ recheck: [] }>();

const redirect = computed(() => {
  const { url, finalUrl } = props.item.checks?.website ?? {};
  const to = hostOf(finalUrl);
  return to && to !== hostOf(url) ? tr('it redirects to {site}', { site: to }) : '';
});
const lines = computed(() => {
  const site = websiteLine(props.item.checks?.website);
  return [
    { ...site, text: [site.text, redirect.value].filter(Boolean).join(', ') },
    companyLine(props.item.checks?.company),
  ];
});
const facts = computed(() => {
  const company = props.item.checks?.company;
  const activity = [trServer(company?.nafLabel ?? null), company?.naf].filter(Boolean).join(', ');
  return [
    ...textFact(tr('Legal name'), company?.officialName),
    ...textFact(tr('SIRET'), company?.siret),
    ...textFact(tr('Industry'), activity),
    ...textFact(tr('Address'), company?.address),
    // Read in its legal notice: mentioned only if it isn't the one in the register
    ...textFact(
      tr('SIRET on their website'),
      props.item.siret === company?.siret ? null : props.item.siret,
    ),
  ];
});
</script>

<template>
  <Fold small name="checks" :title="tr('What I’ve checked')">
    <p v-for="line in lines" :key="line.text" class="line">
      <ToneMark :tone="line.tone" />{{ line.text }}
    </p>
    <Facts v-if="facts.length" :rows="facts" />
    <p v-if="item.verifyState === 'done'" class="muted small">
      {{
        tr(
          'I open their website, look up the company in the French register, and see whether their number and email can work.',
        )
      }}
      <button type="button" class="link" :disabled="busy" @click="emit('recheck')">
        {{ tr('Check again, it’s free') }}
      </button>
    </p>
  </Fold>
</template>

<style scoped>
.line {
  display: flex;
  gap: 8px;
}

.line > .tone {
  margin-top: 3px;
}
</style>
