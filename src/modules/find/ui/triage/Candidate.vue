<script setup lang="ts">
/**
 * Un lieu, assez grand pour décider sans ouvrir son site : ce que c'est, ce qui coince, pourquoi lui, comment le
 * joindre. Le reste s'ouvre en dessous.
 */
import { computed, ref } from 'vue';

import { Icon } from '../../../../sdk/components';
import { formatMoney, infoSections, leads, safeUrl, tr, trServer } from '../../../../sdk/ui';

import type { DiscoveryItem, DiscoverySearchDetail } from '../../shared/types';
import SiteMark from './SiteMark.vue';
import { headFacts, otherColumns } from '../plan/plan';
import { checkingCost } from '../words';
import { placeOf } from './candidate';
import CandidateChecks from './CandidateChecks.vue';
import CandidateContacts from './CandidateContacts.vue';
import CandidateOrigin from './CandidateOrigin.vue';
import CandidatePrep from './CandidatePrep.vue';
import CandidateReasons from './CandidateReasons.vue';
import { knownAs } from './known';
import ToneMark from './ToneMark.vue';
import { alertsOf, inside, plainText, verdictOf, whyRejected } from './verdict';

const props = defineProps<{
  item: DiscoveryItem;
  search: DiscoverySearchDetail;
  active: boolean;
  busy: boolean;
  /** Une fonction et non un événement : la réponse peut arriver alors que la carte est déjà partie */
  replace: (item: DiscoveryItem) => void;
}>();
const emit = defineEmits<{ recheck: []; reverify: [] }>();

const views = [
  { key: 'overview', label: tr('Vue d’ensemble') },
  { key: 'criteria', label: tr('Critères et détails') },
  { key: 'contacts', label: tr('Coordonnées') },
  { key: 'sources', label: tr('Sources') },
] as const;
const view = ref<(typeof views)[number]['key']>('overview');
const overview = computed(() => view.value === 'overview');
const site = computed(() => safeUrl(props.item.website));
const lines = computed(() => {
  const verdict = verdictOf(props.item);
  return verdict ? [verdict, ...alertsOf(props.item)] : [];
});
const opinion = computed(() => plainText(props.item.fitReason));

/** Ce qu'il a trouvé d'utile à savoir : la capacité et le prix d'abord */
const facts = computed(() => {
  const { plan } = props.search;
  return [
    ...headFacts(props.item, plan),
    ...otherColumns(plan).map(({ key, label }) => ({
      key: `custom-${key}`,
      label: trServer(label),
      value: props.item.enrichments[key]?.value?.trim(),
    })),
  ].filter(({ value }) => value);
});

const known = computed(() => knownAs(props.item, leads.value));
const unverified = computed(() => {
  if (props.item.qualification || known.value) return '';
  if (props.item.verifyState === 'error') return tr('Je n’ai pas réussi à le vérifier.');
  return props.active ? tr('Je le vérifie en ce moment.') : tr('Je ne l’ai pas encore vérifié.');
});
const reverifyLabel = computed(() =>
  tr('Le vérifier, environ {cost}', {
    cost: formatMoney(checkingCost(props.search.estimate, 1)),
  }),
);
/** Plus rien à décider ici, et pourquoi */
const settled = computed(() => {
  const { status, rejectReason } = props.item;
  if (known.value) return `${known.value.text}.`;
  if (status === 'accepted') return tr('Tu l’as gardé, il est dans tes clients.');
  if (status !== 'rejected') return '';
  const why = rejectReason && whyRejected(rejectReason);
  return why ? tr('Tu l’as écarté : {why}.', { why: inside(why) }) : tr('Tu l’as écarté.');
});
</script>

<template>
  <article class="card" :aria-label="item.name">
    <header>
      <SiteMark :name="item.name" :website="item.website" :size="56" />
      <div class="who">
        <h2>{{ item.name }}</h2>
        <p class="text-2">{{ placeOf(item) }}</p>
      </div>
      <a v-if="site" class="btn" :href="site" target="_blank" rel="noopener noreferrer"
        ><Icon name="external" :size="17" />{{ tr('Ouvrir son site') }}</a
      >
    </header>

    <div class="chips" role="group" :aria-label="tr('Affichage')">
      <button
        v-for="{ key, label } in views"
        :key="key"
        type="button"
        class="chip sm"
        :aria-pressed="view === key"
        @click="view = key"
      >
        {{ label }}
      </button>
    </div>

    <nav v-if="overview && known?.clientId" class="client-info" :aria-label="tr('Infos')">
      <RouterLink
        v-for="section in infoSections"
        :key="section.key"
        :to="{ path: `/clients/${known.clientId}/info`, query: { section: section.key } }"
        class="btn sm"
        >{{ section.label }}</RouterLink
      >
    </nav>

    <div v-if="overview || (view === 'criteria' && (lines.length || opinion))" class="verdict">
      <p v-if="overview && settled" class="line">
        <ToneMark :tone="item.status === 'accepted' ? 'ok' : 'none'" />
        <span>
          {{ settled }}
          <RouterLink v-if="known?.clientId" class="link" :to="`/clients/${known.clientId}`">{{
            tr('Voir ce client')
          }}</RouterLink>
        </span>
      </p>
      <p v-for="line in overview ? lines.slice(0, 1) : lines" :key="line.text" class="line">
        <ToneMark :tone="line.tone" />
        <span>
          {{ line.text }}
          <small v-if="!overview && line.action" class="guidance">{{ line.action }}</small>
        </span>
      </p>
      <p v-if="overview && unverified" class="line">
        <ToneMark :tone="item.verifyState === 'error' ? 'warn' : 'none'" />
        <span>
          {{ unverified }} {{ trServer(item.verifyError) }}
          <button
            v-if="!active && item.status === 'pending'"
            type="button"
            class="link"
            :disabled="busy"
            @click="emit('reverify')"
          >
            {{ reverifyLabel }}
          </button>
        </span>
      </p>
      <p v-if="opinion" :class="{ excerpt: overview }">{{ opinion }}</p>
    </div>

    <CandidateReasons v-if="view === 'criteria'" :item="item" />

    <dl
      v-if="facts.length && (overview || view === 'criteria')"
      class="facts"
      :class="{ overview }"
    >
      <div v-for="fact in overview ? facts.slice(0, 6) : facts" :key="fact.key">
        <dt>{{ fact.label }}</dt>
        <dd :class="{ excerpt: overview }">{{ fact.value }}</dd>
      </div>
    </dl>

    <CandidateContacts v-show="view === 'contacts'" :item="item" :replace="replace" />

    <div v-if="view === 'sources'">
      <CandidatePrep :item="item" :replace="replace" />
      <CandidateChecks :item="item" :busy="busy" @recheck="emit('recheck')" />
      <CandidateOrigin :item="item" :columns="search.plan.enrichments" />
    </div>
  </article>
</template>

<style scoped>
.card {
  container-type: inline-size;
  display: grid;
  gap: var(--s4);
  padding: clamp(14px, 3%, 24px);
  border: 1px solid var(--line);
  background: var(--surface);
}

header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s3) var(--s4);
}

.client-info {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
}

.who {
  flex: 1 1 200px;
  min-width: 0;
}

h2 {
  font-size: var(--fs-24);
  overflow-wrap: anywhere;
}

.facts {
  display: grid;
  gap: var(--s3);
}

.facts > div {
  padding: 9px 12px;
  min-width: 0;
  border-radius: var(--r);
  background: var(--sunken);
}

.facts.overview {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@container (min-width: 780px) {
  .facts.overview {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container (max-width: 440px) {
  .facts.overview {
    grid-template-columns: minmax(0, 1fr);
  }
}

dt {
  color: var(--muted);
  font-size: var(--fs-14);
}

dd {
  font-weight: 500;
  overflow-wrap: anywhere;
  line-height: 1.4;
}

.excerpt {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.verdict {
  display: grid;
  gap: 6px;
}

.line {
  display: flex;
  gap: 8px;
  font-weight: 500;
}

.line > .tone {
  margin-top: 3px;
}

.guidance {
  display: block;
  color: var(--muted);
  font-size: var(--fs-14);
  font-weight: 400;
}
</style>
