<script setup>
/** « Il est chez Privateaser, je réponds quoi ? » : son prix et nos arguments d'abord, tout ce qu'on sait de lui ensuite */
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
    // Celui qui a dit un prix n'est nommé qu'à ceux qui le suivent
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
    ? t(
        'Ce site n’affiche presque aucun texte à une lecture automatique. Remplis la fiche à la main.',
      )
    : competitor.value.failure,
);
const known = computed(() => knownPrice(data.value.prices));
const kindText = computed(() => {
  const { kinds } = data.value;
  const { kind } = competitor.value;
  if (!kind || kinds.length < 2) return '';
  if (kind === 'both') return t('Pour tous tes clients');
  const label = kinds.find(({ key }) => key === kind)?.label;
  return label ? t('Pour les {kinds}', { kinds: label.toLowerCase() }) : '';
});

on('competitors.read', async (event) => {
  if (event.data.id !== id.value) return;
  const mode = reading.value?.mode;
  await reload();
  // Un échec s'affiche sur la page
  if (!mode || competitor.value.failure) return;
  const count = data.value.prices.filter(({ sourceUrl }) => sourceUrl).length;
  core.ui.toast({
    text:
      mode !== 'prices'
        ? t('C’est lu, sa fiche est à jour')
        : count > 1
          ? t('{count} prix trouvés sur son site', { count })
          : count
            ? t('Un prix trouvé sur son site')
            : t('Son site n’affiche aucun prix'),
  });
});

/** Ce qui sert à préparer un appel plus qu'à répondre pendant */
const OFFER = [
  {
    field: 'pricing',
    title: t('Offre et prix publics'),
    placeholder: t('Formules, commission, ce qui est affiché sur son site'),
  },
  { field: 'features', title: t('Fonctionnalités'), placeholder: t('Ce que fait son outil') },
  { field: 'strengths', title: t('Ses forces'), placeholder: t('Ce que ses clients aiment') },
];

/* ---- Gestes -------------------------------------------------------------------------------------------------------------- */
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
const save = (changes, done = t('C’est noté')) =>
  run(() => core.data.update({ collection: 'competitors', id: id.value, data: changes }), done);

const read = (mode) => run(() => startReading(competitor.value, mode));
async function readAll() {
  const sure =
    !isFilled(competitor.value) ||
    (await core.ui.confirm({
      title: t('Relire son site ?'),
      text: t('Sa fiche sera réécrite, même ce que tu as corrigé. Tes notes ne changent pas.'),
      yes: t('Relire son site'),
    }));
  if (sure) await read('replace');
}
async function remove() {
  const { name } = competitor.value;
  const sure = await core.ui.confirm({
    title: t('Supprimer {name} ?', { name }),
    text: t(
      'Sa fiche et ses prix partent avec. Les clients qui sont chez lui restent dans ta liste.',
    ),
    yes: t('Supprimer'),
    danger: true,
  });
  if (!sure) return;
  try {
    await core.server.run({ name: 'remove', input: { id: id.value } });
    core.ui.toast({ text: t('Supprimé') });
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
            label: readAt ? t('Relire son site') : t('Lire son site'),
            hint: t('Réécrit sa fiche, sauf tes notes'),
            icon: 'refresh',
            disabled,
          },
          { key: 'prices', label: t('Lire seulement ses prix'), icon: 'tag', disabled },
        ]
      : []),
    { key: 'edit', label: t('Modifier'), hint: t('Son nom, son site'), icon: 'edit' },
    ...(data.value.me?.role === 'admin'
      ? [{ key: 'remove', label: t('Supprimer'), icon: 'trash', danger: true, separated: true }]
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
  <Page :title="competitor?.name ?? t('Concurrent')" back="">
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
        :aria-label="t('Autres actions')"
        align="end"
        button-class="btn icon"
        @select="act"
      />
    </template>

    <p v-if="error && !data" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else-if="!data" />
    <template v-else>
      <p v-if="reading" class="notice info" role="status">
        {{
          reading.mode === 'prices'
            ? t('Je relève les prix affichés sur son site. Tu peux quitter la page.')
            : t(
                'Je lis son site et je cherche des avis sur lui. Ça prend quelques minutes, tu peux quitter la page.',
              )
        }}
      </p>
      <p v-else-if="competitor.failure" class="notice" role="status">
        <span class="grow">{{ failure }}</span>
        <button type="button" class="link" :disabled="busy" @click="readAll">
          {{ t('Réessayer') }}
        </button>
      </p>
      <p v-else-if="!competitor.website" class="notice info">
        <span class="grow">{{ t('Donne-moi l’adresse de son site et je remplis sa fiche.') }}</span>
        <button type="button" class="link" @click="dialog = 'edit'">
          {{ t('Ajouter son site') }}
        </button>
      </p>
      <p v-else-if="!competitor.readAt" class="notice info">
        <span class="grow">{{ t('Je n’ai pas encore lu son site.') }}</span>
        <button type="button" class="link" :disabled="busy" @click="readAll">
          {{ t('Le lire') }}
        </button>
      </p>

      <div class="card">
        <div class="card-head">
          <div>
            <p class="price">{{ known?.price ?? t('On ne connaît pas son prix') }}</p>
            <p class="muted">
              <template v-if="known">
                {{ known.origin }}
                {{ known.site ? t('(son site affiche {price})', { price: known.site }) : '' }}
              </template>
              <template v-else>{{ t('Demande-le au prochain appel.') }}</template>
            </p>
          </div>
          <button type="button" class="btn primary" @click="dialog = 'price'">
            {{ t('Noter un prix') }}
          </button>
        </div>
        <EditableText
          :title="t('Pourquoi passer chez toi')"
          :placeholder="t('Les arguments qui marchent face à eux')"
          :value="competitor.pitch"
          @save="save({ pitch: $event })"
        />
      </div>
      <Grid :columns="2" :min="240">
        <EditableText
          :title="t('Pourquoi ils l’ont choisi')"
          :placeholder="t('Ce qui décide leurs clients, et ce qui les retient')"
          :value="competitor.reasons"
          @save="save({ reasons: $event })"
        />
        <EditableText
          :title="t('Ses faiblesses')"
          :placeholder="t('Ce dont ses clients se plaignent')"
          :value="competitor.weaknesses"
          @save="save({ weaknesses: $event })"
        />
      </Grid>

      <PriceList v-if="data.prices.length" :prices="data.prices" :me="data.me" @changed="reload" />

      <EditableText
        :title="t('Mes notes')"
        :placeholder="t('Ce que tu apprends au fil des appels')"
        :value="competitor.notes"
        @save="save({ notes: $event })"
      />

      <div>
        <Fold :title="t('Son offre en détail')">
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
        <Fold v-if="competitor.readAt" :title="t('Ce que j’ai lu sur lui')">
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
        {{ t('Fiche modifiée {ago}.', { ago: ago(competitor.updatedAt) }) }}
      </p>

      <CompetitorDialog
        v-if="dialog === 'edit'"
        :competitor="competitor"
        @saved="saved(t('C’est noté'))"
        @close="dialog = null"
      />
      <PriceDialog
        v-if="dialog === 'price'"
        :competitor="competitor"
        @saved="saved(t('Prix noté'))"
        @close="dialog = null"
      />
      <ClientDialog
        v-if="dialog === 'client'"
        :competitor="competitor"
        @saved="saved(t('{name} est ajouté', { name: $event }))"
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
