<script setup lang="ts">
/** « Ce que j'ai contrôlé » : son site et l'entreprise au registre. Le téléphone et l'e-mail sont dits à côté d'eux. */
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
  return to && to !== hostOf(url) ? tr('il renvoie vers {site}', { site: to }) : '';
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
    ...textFact(tr('Raison sociale'), company?.officialName),
    ...textFact(tr('SIRET'), company?.siret),
    ...textFact(tr('Activité'), activity),
    ...textFact(tr('Adresse'), company?.address),
    // Lu dans ses mentions légales : dit seulement s'il n'est pas celui du registre
    ...textFact(
      tr('SIRET sur son site'),
      props.item.siret === company?.siret ? null : props.item.siret,
    ),
  ];
});
</script>

<template>
  <Fold small name="checks" :title="tr('Ce que j’ai contrôlé')">
    <p v-for="line in lines" :key="line.text" class="line">
      <ToneMark :tone="line.tone" />{{ line.text }}
    </p>
    <Facts v-if="facts.length" :rows="facts" />
    <p v-if="item.verifyState === 'done'" class="muted small">
      {{
        tr(
          'J’ouvre son site, je cherche l’entreprise au registre français, et je regarde si son numéro et son e-mail peuvent marcher.',
        )
      }}
      <button type="button" class="link" :disabled="busy" @click="emit('recheck')">
        {{ tr('Recontrôler, c’est gratuit') }}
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
