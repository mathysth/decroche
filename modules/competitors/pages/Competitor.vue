<script setup>
/** “They use Privateaser, what do I say?”: its price and our arguments first, everything we know about it after */
import { computed, ref } from 'vue';
import { ago, core, on, t, useAsync, usePlace } from 'decroche';

import { hostOf, isReading, NO_TEXT } from '../competitors.js';
import ClientDialog from '../parts/ClientDialog.vue';
import ClientList from '../parts/ClientList.vue';
import CompetitorDialog from '../parts/CompetitorDialog.vue';
import PriceDialog from '../parts/PriceDialog.vue';
import PriceList from '../parts/PriceList.vue';
import ReadingReport from '../parts/ReadingReport.vue';
import { isFilled, list, newestFirst, startReading } from '../store.js';
import { knownPrice } from '../texts.js';

const place = usePlace();
const id = computed(() => Number(place.value.rest[0]));

const { data, error, reload } = useAsync(async () => {
  const where = { competitorId: id.value };
  const [competitor, prices, paid, links, kinds, me] = await Promise.all([
    core.data.get({ collection: 'competitors', id: id.value }),
    list('prices', { where }),
    list('paid', { where }),
    list('clients', { where }),
    core.clients.kinds(),
    core.team.me(),
  ]);
  const ids = [...new Set([...links, ...paid].map(({ clientId }) => clientId))];
  const clients = ids.length ? await core.clients.list({ ids, limit: 2000 }) : [];
  const clientOf = (wanted) => clients.find((client) => client.id === wanted);
  return {
    competitor,
    // Whoever gave a price is only named to those who follow them
    prices: newestFirst(prices).map((price) => {
      const told = paid.find(({ priceId }) => priceId === price.id);
      return { ...price, told, client: told && clientOf(told.clientId) };
    }),
    clients: links
      .flatMap(({ clientId }) => clientOf(clientId) ?? [])
      .sort((a, b) => a.name.localeCompare(b.name)),
    kinds,
    me,
  };
});
const competitor = computed(() => data.value?.competitor);
const reading = computed(() => (isReading(competitor.value) ? competitor.value.reading : null));
const failure = computed(() =>
  competitor.value.failure === NO_TEXT
    ? t('This website shows almost no text when read automatically. Fill in the page by hand.')
    : competitor.value.failure && t(competitor.value.failure),
);
const known = computed(() => knownPrice(data.value.prices));
const kindText = computed(() => {
  const { kinds } = data.value;
  const { kind } = competitor.value;
  if (!kind || kinds.length < 2) return '';
  if (kind === 'both') return t('For all your clients');
  const label = kinds.find(({ key }) => key === kind)?.label;
  return label ? t('For {kinds}', { kinds: label.toLowerCase() }) : '';
});

on('competitors.read', async (event) => {
  if (event.data.id !== id.value) return;
  const mode = reading.value?.mode;
  await reload();
  // A failure shows on the page
  if (!mode || competitor.value.failure) return;
  const count = data.value.prices.filter(({ sourceUrl }) => sourceUrl).length;
  core.ui.toast({
    text:
      mode !== 'prices'
        ? t('All read, their page is up to date')
        : count > 1
          ? t('{count} prices found on their website', { count })
          : count
            ? t('One price found on their website')
            : t('Their website shows no prices'),
  });
});

/** What helps prepare a call more than answer during one */
const OFFER = [
  {
    field: 'pricing',
    title: t('Offer and public prices'),
    placeholder: t('Plans, commission, what their website shows'),
  },
  { field: 'features', title: t('Features'), placeholder: t('What their tool does') },
  { field: 'strengths', title: t('Their strengths'), placeholder: t('What their clients like') },
];

/* ---- Actions ----------------------------------------------------------------------------------------------------- */
const dialog = ref(null);
const busy = ref(false);
async function run(change, done) {
  busy.value = true;
  try {
    await change();
    if (done) core.ui.toast({ text: done });
    await reload();
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  } finally {
    busy.value = false;
  }
}
async function saved(text) {
  dialog.value = null;
  core.ui.toast({ text });
  await reload();
}
const save = (changes, done = t('Noted')) =>
  run(() => core.data.update({ collection: 'competitors', id: id.value, data: changes }), done);

const read = (mode) => run(() => startReading(competitor.value, mode));
async function readAll() {
  const sure =
    !isFilled(competitor.value) ||
    (await core.ui.confirm({
      title: t('Read their website again?'),
      text: t('Their page will be rewritten, even what you corrected. Your notes don’t change.'),
      yes: t('Read their website again'),
    }));
  if (sure) await read('replace');
}
async function remove() {
  const { name } = competitor.value;
  const sure = await core.ui.confirm({
    title: t('Delete {name}?', { name }),
    text: t('Their page and prices go too. The clients who use them stay in your list.'),
    yes: t('Delete'),
    danger: true,
  });
  if (!sure) return;
  try {
    await core.server.run({ name: 'remove', input: { id: id.value } });
    core.ui.toast({ text: t('Deleted') });
    core.ui.go({ to: './', replace: true });
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  }
}

const menu = computed(() => {
  const { website, readAt } = competitor.value;
  const disabled = !!reading.value;
  return [
    ...(website
      ? [
          {
            key: 'read',
            label: readAt ? t('Read their website again') : t('Read their website'),
            hint: t('Rewrites their page, except your notes'),
            icon: 'refresh',
            disabled,
          },
          { key: 'prices', label: t('Only read their prices'), icon: 'tag', disabled },
        ]
      : []),
    { key: 'edit', label: t('Edit'), hint: t('Their name, their website'), icon: 'edit' },
    ...(data.value.me?.role === 'admin'
      ? [{ key: 'remove', label: t('Delete'), icon: 'trash', danger: true, separated: true }]
      : []),
  ];
});
function act(key) {
  if (key === 'read') readAll();
  else if (key === 'prices') read('prices');
  else if (key === 'edit') dialog.value = 'edit';
  else remove();
}
</script>

<template>
  <Page :title="competitor?.name ?? t('Competitor')" back="">
    <template v-if="competitor && (kindText || competitor.website)" #text>
      {{ kindText }}{{ kindText && competitor.website ? ', ' : '' }}
      <Link v-if="competitor.website" :to="competitor.website">{{
        hostOf(competitor.website)
      }}</Link>
    </template>
    <template v-if="competitor" #actions>
      <Menu
        :items="menu"
        icon="more"
        :aria-label="t('More actions')"
        align="end"
        button-class="btn icon"
        @select="act"
      />
    </template>

    <p v-if="error && !data" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Try again') }}</button>
    </p>
    <Spinner v-else-if="!data" />
    <template v-else>
      <p v-if="reading" class="notice info" role="status">
        {{
          reading.mode === 'prices'
            ? t('I’m collecting the prices shown on their website. You can leave this page.')
            : t(
                'I’m reading their website and looking for reviews. It takes a few minutes, you can leave this page.',
              )
        }}
      </p>
      <p v-else-if="competitor.failure" class="notice" role="status">
        <span class="grow">{{ failure }}</span>
        <button type="button" class="link" :disabled="busy" @click="readAll">
          {{ t('Try again') }}
        </button>
      </p>
      <p v-else-if="!competitor.website" class="notice info">
        <span class="grow">{{
          t('Give me their website address and I’ll fill in their page.')
        }}</span>
        <button type="button" class="link" @click="dialog = 'edit'">
          {{ t('Add their website') }}
        </button>
      </p>
      <p v-else-if="!competitor.readAt" class="notice info">
        <span class="grow">{{ t('I haven’t read their website yet.') }}</span>
        <button type="button" class="link" :disabled="busy" @click="readAll">
          {{ t('Read it') }}
        </button>
      </p>

      <div class="card">
        <div class="card-head">
          <div>
            <p class="price">{{ known?.price ?? t('We don’t know their price') }}</p>
            <p class="muted">
              <template v-if="known">
                {{ known.origin }}
                {{ known.site ? t('(their website shows {price})', { price: known.site }) : '' }}
              </template>
              <template v-else>{{ t('Ask on your next call.') }}</template>
            </p>
          </div>
          <button type="button" class="btn primary" @click="dialog = 'price'">
            {{ t('Record a price') }}
          </button>
        </div>
        <EditableText
          :title="t('Why switch to you')"
          :placeholder="t('The arguments that work against them')"
          :value="competitor.pitch"
          @save="save({ pitch: $event })"
        />
      </div>
      <Grid :columns="2" :min="240">
        <EditableText
          :title="t('Why their clients chose them')"
          :placeholder="t('What wins their clients over, and what keeps them')"
          :value="competitor.reasons"
          @save="save({ reasons: $event })"
        />
        <EditableText
          :title="t('Their weaknesses')"
          :placeholder="t('What their clients complain about')"
          :value="competitor.weaknesses"
          @save="save({ weaknesses: $event })"
        />
      </Grid>

      <PriceList v-if="data.prices.length" :prices="data.prices" :me="data.me" @changed="reload" />

      <EditableText
        :title="t('My notes')"
        :placeholder="t('What you learn from your calls')"
        :value="competitor.notes"
        @save="save({ notes: $event })"
      />

      <div>
        <Fold :title="t('Their offer in detail')">
          <div class="stack offer">
            <EditableText
              v-for="{ field, title, placeholder } in OFFER"
              :key="field"
              :level="3"
              :title="title"
              :placeholder="placeholder"
              :value="competitor[field]"
              @save="save({ [field]: $event })"
            />
          </div>
        </Fold>
        <Fold v-if="competitor.readAt" :title="t('What I read about them')">
          <ReadingReport :competitor="competitor" />
        </Fold>
      </div>

      <Company
        :model-value="competitor.company"
        :name="competitor.name"
        :website="competitor.website"
        @update:model-value="save({ company: $event }, '')"
      />
      <ClientList :clients="data.clients" :competitor="competitor" @add="dialog = 'client'" />
      <p class="muted small">
        {{ t('Page updated {ago}.', { ago: ago(competitor.updatedAt) }) }}
      </p>

      <CompetitorDialog
        v-if="dialog === 'edit'"
        :competitor="competitor"
        @saved="saved(t('Noted'))"
        @close="dialog = null"
      />
      <PriceDialog
        v-if="dialog === 'price'"
        :competitor="competitor"
        @saved="saved(t('Price recorded'))"
        @close="dialog = null"
      />
      <ClientDialog
        v-if="dialog === 'client'"
        :competitor="competitor"
        @saved="saved(t('{name} is added', { name: $event }))"
        @close="dialog = null"
      />
    </template>
  </Page>
</template>

<style scoped>
.price {
  font-size: var(--fs-24);
  font-weight: 650;
  line-height: var(--lh-tight);
  letter-spacing: -0.02em;
}

.offer {
  gap: var(--s5);
  padding-top: var(--s2);
}
</style>
