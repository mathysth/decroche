<script setup lang="ts">
/** Tous les prix connus, un par un : ceux qu'on a notés, puis ceux de son site */
import { computed } from 'vue';

import { Icon } from '../../../sdk/components';
import { ago, isAdmin, me, safeUrl, tr } from '../../../sdk/ui';

import type { CompetitorDetail, CompetitorPrice } from '../shared/competitors';
import { priceText, spreadsText } from './prices';

const props = defineProps<{ competitor: CompetitorDetail; busy: boolean }>();
const emit = defineEmits<{ remove: [price: CompetitorPrice] }>();

const groups = computed(() => {
  const { prices, ranges, publicRanges } = props.competitor;
  return [
    {
      title: tr('Prix notés'),
      ranges,
      prices: prices.filter((price) => !price.sourceUrl),
    },
    {
      title: tr('Ce qu’affiche son site'),
      ranges: publicRanges,
      prices: prices.filter((price) => price.sourceUrl),
    },
  ].filter((group) => group.prices.length);
});

/** Un commercial ne retire que les prix qu'il a notés : le serveur refuse les autres */
const removable = (price: CompetitorPrice) =>
  isAdmin.value || (!price.sourceUrl && price.userName === me.value?.name);

/** Après le nom du client : « l’a dit à Camille hier » */
const toldText = ({ userName, observedAt }: CompetitorPrice) =>
  userName
    ? tr('l’a dit à {userName} {ago}', { userName, ago: ago(observedAt) })
    : tr('l’a dit {ago}', { ago: ago(observedAt) });
const notedText = ({ userName, observedAt }: CompetitorPrice) =>
  userName
    ? tr('Noté par {userName} {ago}', { userName, ago: ago(observedAt) })
    : tr('Noté {ago}', { ago: ago(observedAt) });
</script>

<template>
  <section>
    <h2 class="section-title">{{ tr('Ses prix') }}</h2>
    <template v-for="group in groups" :key="group.title">
      <h3>
        {{ group.title }}
        <span v-if="group.prices.length > 1" class="muted small">{{
          spreadsText(group.ranges)
        }}</span>
      </h3>
      <ul class="list-plain">
        <li v-for="price in group.prices" :key="price.id">
          <div class="grow">
            <p>
              <strong class="num">{{ priceText(price.amount, price.unit) }}</strong><template
                v-if="price.plan"
                >{{ `, ${price.plan}` }}</template
              >
            </p>
            <p class="muted small">
              <template v-if="price.leadId">
                <RouterLink :to="`/clients/${price.leadId}`">{{
                  price.leadName || tr('Un client')
                }}</RouterLink>
                {{ toldText(price) }}
              </template>
              <template v-else-if="price.sourceUrl">
                <a
                  :href="safeUrl(price.sourceUrl) ?? undefined"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ tr('Lu sur son site') }}</a
                >
                {{ ago(price.observedAt) }}
              </template>
              <template v-else>{{ notedText(price) }}</template>
            </p>
            <p v-if="price.note" class="small">{{ price.note }}</p>
          </div>
          <button
            v-if="removable(price)"
            type="button"
            class="btn ghost icon sm"
            :disabled="busy"
            :title="tr('Supprimer')"
            :aria-label="
              tr('Supprimer le prix de {price}', { price: priceText(price.amount, price.unit) })
            "
            @click="emit('remove', price)"
          >
            <Icon name="trash" :size="16" />
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
section {
  margin-top: var(--s8);
}

h3 {
  margin: var(--s4) 0 var(--s1);
}

h3 .small {
  margin-left: 6px;
  font-weight: 400;
}

li {
  display: flex;
  align-items: center;
  gap: var(--s3);
  padding: 10px 0;
  overflow-wrap: anywhere;
}

li + li {
  border-top: 1px solid var(--line-soft);
}
</style>
