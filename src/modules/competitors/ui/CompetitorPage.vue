<script setup lang="ts">
/** « Il est chez Privateaser, je réponds quoi ? » : son prix et nos arguments d'abord, tout ce qu'on sait de lui ensuite */
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  CompanyCard,
  EditableText,
  Fold,
  type MenuItem,
  SectionPage,
  UiMenu,
} from '../../../sdk/components';
import {
  ago,
  api,
  confirmAction,
  errorMessage,
  hostOf,
  isAdmin,
  kindsLabel,
  loadLeads,
  safeUrl,
  toast,
  tr,
  trServer,
} from '../../../sdk/ui';

import type {
  CompetitorDetail,
  CompetitorKind,
  CompetitorPrice,
  CompetitorTextField,
} from '../shared/competitors';
import { loadCompetitors } from './competitors';
import CompetitorDialog from './CompetitorDialog.vue';
import ClientList from './ClientList.vue';
import { useCompetitor } from './competitor';
import CompetitorClientDialog from './CompetitorClientDialog.vue';
import PriceDialog from './PriceDialog.vue';
import PriceList from './PriceList.vue';
import { knownPrice, priceText, spreadsText } from './prices';
import ReadingReport from './ReadingReport.vue';

const props = defineProps<{ id: number }>();
const router = useRouter();
const LIST = '/sales/competitors';

const { competitor, error, busy, pricesOnly, load, update, run, read, readPrices, readAgain } =
  useCompetitor(props.id);

const kindText = (kind: CompetitorKind): string =>
  tr('Pour les {kinds}', { kinds: kindsLabel(kind).toLowerCase() });
const answer = computed(() => competitor.value && knownPrice(competitor.value));
/** Ce qui sert à préparer un appel plus qu'à répondre pendant */
const OFFER: { field: CompetitorTextField; title: string; placeholder: string }[] = [
  {
    field: 'pricing',
    title: tr('Offre et prix publics'),
    placeholder: tr('Formules, commission, ce qui est affiché sur son site'),
  },
  {
    field: 'features',
    title: tr('Fonctionnalités'),
    placeholder: tr('Ce que fait son outil'),
  },
  { field: 'strengths', title: tr('Ses forces'), placeholder: tr('Ce que ses clients aiment') },
];

/* ---- Gestes -------------------------------------------------------------------------------------------------------------- */
type Dialog = 'edit' | 'price' | 'client';
const dialog = ref<Dialog | null>(null);
function saved(detail: CompetitorDetail): void {
  dialog.value = null;
  update(detail);
}

const save = (field: CompetitorTextField, value: string | null) =>
  run(
    () => api.patch<CompetitorDetail>(`/modules/competitors/${props.id}`, { [field]: value }),
    tr('C’est noté'),
  );

async function removePrice(price: CompetitorPrice): Promise<void> {
  const ok = await confirmAction({
    title: tr('Supprimer ce prix ?'),
    message: priceText(price.amount, price.unit),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (ok)
    await run(
      () => api.delete<CompetitorDetail>(`/modules/competitors/${props.id}/prices/${price.id}`),
      tr('Supprimé'),
    );
}

async function remove(): Promise<void> {
  if (!competitor.value) return;
  const ok = await confirmAction({
    title: tr('Supprimer {name} ?', { name: competitor.value.name }),
    message: tr(
      'Sa fiche et ses prix partent avec. Les clients qui sont chez lui restent dans ta liste.',
    ),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (!ok) return;
  try {
    await api.delete(`/modules/competitors/${props.id}`);
    toast(tr('Supprimé'));
    void loadCompetitors().catch(() => undefined);
    void loadLeads();
    await router.push(LIST);
  } catch (e) {
    toast(errorMessage(e), 'danger');
  }
}

const menu = computed<MenuItem[]>(() => {
  const { running, at } = competitor.value?.analysis ?? {};
  return [
    ...(competitor.value?.website
      ? [
          {
            key: 'read',
            label: at ? tr('Relire son site') : tr('Lire son site'),
            hint: tr('Réécrit sa fiche, sauf tes notes'),
            icon: 'refresh' as const,
            disabled: running,
          },
          {
            key: 'prices',
            label: tr('Lire seulement ses prix'),
            icon: 'tag' as const,
            disabled: running,
          },
        ]
      : []),
    { key: 'edit', label: tr('Modifier'), hint: tr('Son nom, son site'), icon: 'edit' },
    ...(isAdmin.value
      ? [
          {
            key: 'remove',
            label: tr('Supprimer'),
            icon: 'trash' as const,
            danger: true,
            separated: true,
          },
        ]
      : []),
  ];
});
function onMenu(key: string): void {
  if (key === 'read') void read();
  else if (key === 'prices') void readPrices();
  else if (key === 'edit') dialog.value = 'edit';
  else void remove();
}
</script>

<template>
  <SectionPage
    :title="competitor?.name ?? tr('Concurrent')"
    :back="{ to: LIST, label: tr('Concurrents') }"
  >
    <template v-if="competitor && (competitor.kind || competitor.website)" #text>
      {{ competitor.kind ? kindText(competitor.kind) : ''
      }}{{ competitor.kind && competitor.website ? ', ' : '' }}
      <a
        v-if="competitor.website"
        :href="safeUrl(competitor.website) ?? undefined"
        target="_blank"
        rel="noopener noreferrer"
        >{{ hostOf(competitor.website) }}</a
      >
    </template>
    <template v-if="competitor" #actions>
      <UiMenu
        :items="menu"
        icon="more"
        :aria-label="tr('Autres actions')"
        align="end"
        button-class="btn icon"
        @select="onMenu"
      />
    </template>

    <p v-if="error && !competitor" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <div v-else-if="!competitor" class="stack" aria-busy="true">
      <span class="skeleton block"></span>
      <span v-for="n in 3" :key="n" class="skeleton"></span>
    </div>
    <template v-else>
      <p v-if="competitor.analysis.running" class="notice info" role="status">
        {{
          pricesOnly
            ? tr('Je relève les prix affichés sur son site. Tu peux quitter la page.')
            : tr(
                'Je lis son site et je cherche des avis sur lui. Ça prend quelques minutes, tu peux quitter la page.',
              )
        }}
      </p>
      <p v-else-if="competitor.analysis.error" class="notice" role="status">
        <span class="grow">{{ trServer(competitor.analysis.error) }}</span>
        <button type="button" class="link" :disabled="busy" @click="readAgain">
          {{ tr('Réessayer') }}
        </button>
      </p>
      <p v-else-if="!competitor.website" class="notice info">
        <span class="grow">{{
          tr('Donne-moi l’adresse de son site et je remplis sa fiche.')
        }}</span>
        <button type="button" class="link" @click="dialog = 'edit'">
          {{ tr('Ajouter son site') }}
        </button>
      </p>
      <p v-else-if="!competitor.analysis.at" class="notice info">
        <span class="grow">{{ tr('Je n’ai pas encore lu son site.') }}</span>
        <button type="button" class="link" :disabled="busy" @click="read">
          {{ tr('Le lire') }}
        </button>
      </p>

      <div class="card">
        <div class="card-head">
          <div>
            <p class="price">{{ answer?.price ?? tr('On ne connaît pas son prix') }}</p>
            <p class="muted">
              <template v-if="answer">
                {{ answer.origin }}
                <template v-if="competitor.ranges.length && competitor.publicRanges.length">{{
                  tr('(son site affiche {price})', { price: spreadsText(competitor.publicRanges) })
                }}</template>
              </template>
              <template v-else>{{ tr('Demande-le au prochain appel.') }}</template>
            </p>
          </div>
          <button type="button" class="btn primary" @click="dialog = 'price'">
            {{ tr('Noter un prix') }}
          </button>
        </div>
        <EditableText
          :title="tr('Pourquoi passer chez toi')"
          :placeholder="tr('Les arguments qui marchent face à eux')"
          :value="competitor.pitch"
          @save="save('pitch', $event)"
        />
      </div>
      <div class="pair">
        <EditableText
          :title="tr('Pourquoi ils l’ont choisi')"
          :placeholder="tr('Ce qui décide leurs clients, et ce qui les retient')"
          :value="competitor.reasons"
          @save="save('reasons', $event)"
        />
        <EditableText
          :title="tr('Ses faiblesses')"
          :placeholder="tr('Ce dont ses clients se plaignent')"
          :value="competitor.weaknesses"
          @save="save('weaknesses', $event)"
        />
      </div>

      <PriceList
        v-if="competitor.prices.length"
        :competitor="competitor"
        :busy="busy"
        @remove="removePrice"
      />

      <EditableText
        class="notes"
        :title="tr('Mes notes')"
        :placeholder="tr('Ce que tu apprends au fil des appels')"
        :value="competitor.notes"
        @save="save('notes', $event)"
      />

      <Fold :title="tr('Son offre en détail')">
        <div class="stack offer">
          <EditableText
            v-for="section in OFFER"
            :key="section.field"
            :level="3"
            :title="section.title"
            :placeholder="section.placeholder"
            :value="competitor[section.field]"
            @save="save(section.field, $event)"
          />
        </div>
      </Fold>
      <Fold v-if="competitor.analysis.at" :title="tr('Ce que j’ai lu sur lui')">
        <ReadingReport :at="competitor.analysis.at" :analysis="competitor.analysis" />
      </Fold>

      <CompanyCard
        class="company"
        :company="competitor.company"
        :endpoint="`/modules/competitors/${competitor.id}/company`"
        @updated="update($event as CompetitorDetail)"
      />
      <ClientList :competitor="competitor" @add="dialog = 'client'" />
      <p class="muted small changed">
        {{ tr('Fiche modifiée {ago}.', { ago: ago(competitor.updatedAt) }) }}
      </p>

      <CompetitorDialog
        v-if="dialog === 'edit'"
        :competitor="competitor"
        @saved="saved"
        @close="dialog = null"
      />
      <PriceDialog
        v-if="dialog === 'price'"
        :competitor-id="competitor.id"
        :name="competitor.name"
        @saved="saved"
        @close="dialog = null"
      />
      <CompetitorClientDialog
        v-if="dialog === 'client'"
        :competitor="competitor"
        @saved="saved"
        @close="dialog = null"
      />
    </template>
  </SectionPage>
</template>

<style scoped>
.skeleton {
  height: 48px;
  border-radius: var(--r);
}

.skeleton.block {
  height: 220px;
  border-radius: var(--r-lg);
}

.notice {
  margin-bottom: var(--s4);
}

.price {
  font-size: var(--fs-24);
  font-weight: 650;
  line-height: var(--lh-tight);
  letter-spacing: -0.02em;
}

.pair {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  gap: var(--s6) var(--s8);
  margin-top: var(--s6);
}

.notes {
  margin-top: var(--s8);
}

.offer {
  gap: var(--s5);
  padding-top: var(--s2);
}

.company {
  margin-top: var(--s8);
}

.changed {
  margin-top: var(--s8);
}
</style>
