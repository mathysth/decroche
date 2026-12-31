<script setup>
/** Tous les prix connus, un par un : ceux qu'on a notés, puis ceux de son site */
import { computed, ref } from 'vue';
import { ago, core, t } from 'decroche';

import { groupsOf, priceText, spreadsText } from '../texts.js';

const props = defineProps({ prices: Array, me: Object });
const emit = defineEmits(['changed']);
const groups = computed(() => groupsOf(props.prices));

/** Chacun retire ce qu'il a noté ; un administrateur, tout */
const removable = ({ createdBy, sourceUrl }) =>
  props.me?.role === 'admin' || (!sourceUrl && createdBy?.id === props.me?.id);

/** Après le nom du client : « l’a dit à Camille hier » */
const toldText = ({ createdBy, observedAt }) =>
  createdBy
    ? t('l’a dit à {userName} {ago}', { userName: createdBy.name, ago: ago(observedAt) })
    : t('l’a dit {ago}', { ago: ago(observedAt) });
const notedText = ({ createdBy, observedAt }) =>
  createdBy
    ? t('Noté par {userName} {ago}', { userName: createdBy.name, ago: ago(observedAt) })
    : t('Noté {ago}', { ago: ago(observedAt) });

const busy = ref(false);
async function remove(price) {
  const sure = await core.ui.confirm({
    title: t('Supprimer ce prix ?'),
    text: priceText(price),
    yes: t('Supprimer'),
    danger: true,
  });
  if (!sure) return;
  busy.value = true;
  try {
    if (price.told) await core.data.remove({ collection: 'paid', id: price.told.id });
    await core.data.remove({ collection: 'prices', id: price.id });
    emit('changed');
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section>
    <h2 class="section-title">{{ t('Ses prix') }}</h2>
    <template v-for="group in groups" :key="group.title">
      <h3>
        {{ group.title }}
        <span v-if="group.prices.length > 1" class="muted small">{{
          spreadsText(group.prices)
        }}</span>
      </h3>
      <ul class="list-plain">
        <li v-for="price in group.prices" :key="price.id">
          <div class="grow">
            <p>
              <strong class="num">{{ priceText(price) }}</strong>{{
                price.plan ? `, ${price.plan}` : ''
              }}
            </p>
            <p class="muted small">
              <template v-if="price.client">
                <ClientLink :id="price.client.id" :name="price.client.name" />
                {{ toldText(price) }}
              </template>
              <template v-else-if="price.sourceUrl">
                <Link :to="price.sourceUrl">{{ t('Lu sur son site') }}</Link>
                {{ ago(price.observedAt) }}
              </template>
              <template v-else>{{ notedText(price) }}</template>
            </p>
            <p v-if="price.told?.note || price.note" class="small">
              {{ price.told?.note || price.note }}
            </p>
          </div>
          <button
            v-if="removable(price)"
            type="button"
            class="btn ghost icon sm"
            :disabled="busy"
            :title="t('Supprimer')"
            :aria-label="t('Supprimer le prix de {price}', { price: priceText(price) })"
            @click="remove(price)"
          >
            <Icon name="trash" :size="16" />
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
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
