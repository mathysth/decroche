<script lang="ts">
/** Where the company comes from and where it is kept, for callers without their own API address */
export interface CompanySource {
  search: () => Promise<{ found: boolean; candidates: CompanyCandidate[] }>;
  link: (number: string) => Promise<unknown>;
  unlink: () => Promise<unknown>;
}
</script>

<script setup lang="ts" generic="T extends { company: CompanyInfo | null }">
/**
 * Company of a competitor or a client: legal information and published accounts. With no linked company: search for it,
 * choose among those suggested, or enter its SIRET.
 */
import { computed, ref } from 'vue';

import type { CompanyCandidate, CompanyInfo, CompanySearch } from '../../shared/company';
import { api, errorMessage } from '../api';
import { toast } from '../feedback';
import { formatBigEuros, formatDate } from '../format';
import Icon from './Icon.vue';
import { tr, trServer } from '../../shared/i18n';

const props = defineProps<{
  company: CompanyInfo | null;
  /** API address: `/leads/12/company`; or `source` */
  endpoint?: string;
  source?: CompanySource;
  /** Without a title, inside a section that already has one */
  flat?: boolean;
}>();
/** Up-to-date record, returned by the API */
const emit = defineEmits<{ updated: [detail: T] }>();

const busy = ref<'search' | 'link' | null>(null);
/** Result of the last search; null until a search has been run */
const candidates = ref<CompanyCandidate[] | null>(null);
const changing = ref(false);
const number = ref('');

async function run(kind: 'search' | 'link', action: () => Promise<void>): Promise<void> {
  if (busy.value) return;
  busy.value = kind;
  try {
    await action();
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    busy.value = null;
  }
}

/** That of a client, on this server */
const own: CompanySource = {
  search: async () => {
    const result = await api.post<CompanySearch<T>>(`${props.endpoint}/search`, {});
    emit('updated', result.detail);
    return { found: !!result.detail.company, candidates: result.candidates };
  },
  link: async (value) => emit('updated', await api.put<T>(props.endpoint!, { number: value })),
  unlink: async () => emit('updated', await api.delete<T>(props.endpoint!)),
};
const source = computed(() => props.source ?? own);

const search = () =>
  run('search', async () => {
    const result = await source.value.search();
    candidates.value = result.candidates;
    if (!result.candidates.length && result.found) done(tr('Entreprise trouvée'));
  });

const link = (value: string, message = tr('Entreprise reliée')) =>
  run('link', async () => {
    await source.value.link(value);
    done(message);
  });

const unlink = () =>
  run('link', async () => {
    await source.value.unlink();
    done(tr('Entreprise retirée'));
  });

function done(message: string): void {
  candidates.value = null;
  changing.value = false;
  number.value = '';
  toast(message);
}

const siret = computed(() =>
  props.company?.siret?.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, '$1 $2 $3 $4'),
);
const year = (date: string | null) => date?.slice(0, 4) ?? null;
const candidateLine = (c: CompanyCandidate) =>
  [
    c.city,
    c.createdOn ? tr('créée en {year}', { year: year(c.createdOn) }) : null,
    trServer(c.headcount)?.toLowerCase(),
    c.closed ? tr('fermée') : null,
  ]
    .filter(Boolean)
    .join(', ');
const registryUrl = (siren: string) =>
  `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`;
</script>

<template>
  <section class="company-card">
    <h2 v-if="!flat" class="section-title">{{ tr('Son entreprise') }}</h2>

    <template v-if="company && !changing">
      <p class="name">
        <a :href="registryUrl(company.siren)" target="_blank" rel="noopener noreferrer"
          ><b>{{ company.name }}</b></a
        >
        <span v-if="company.closed" class="tag danger">{{ tr('Fermée') }}</span>
      </p>
      <dl>
        <template v-if="company.createdOn">
          <dt>{{ tr('Créée le') }}</dt>
          <dd>{{ formatDate(company.createdOn) }}</dd>
        </template>
        <dt>{{ tr('Effectif') }}</dt>
        <dd v-if="company.headcount">
          {{ trServer(company.headcount) }}
          <template v-if="company.headcountYear">({{ company.headcountYear }})</template>
        </dd>
        <dd v-else class="muted">{{ tr('Pas publié') }}</dd>
        <template v-if="company.legalForm">
          <dt>{{ tr('Forme') }}</dt>
          <dd>{{ trServer(company.legalForm) }}</dd>
        </template>
        <template v-if="siret">
          <dt>{{ tr('SIRET') }}</dt>
          <dd class="num">{{ siret }}</dd>
        </template>
        <template v-if="company.address">
          <dt>{{ tr('Siège') }}</dt>
          <dd>{{ company.address }}</dd>
        </template>
        <template v-if="company.openSites && company.openSites > 1">
          <dt>{{ tr('Établissements') }}</dt>
          <dd>{{ tr('{openSites} ouverts', { openSites: company.openSites }) }}</dd>
        </template>
      </dl>

      <table v-if="company.accounts.length">
        <thead>
          <tr>
            <th scope="col">{{ tr('Exercice') }}</th>
            <th scope="col">{{ tr('Chiffre d’affaires') }}</th>
            <th scope="col">{{ tr('Résultat net') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in company.accounts" :key="entry.closedOn">
            <th
              scope="row"
              :title="tr('Clos le {closedOn}', { closedOn: formatDate(entry.closedOn) })"
            >
              {{ year(entry.closedOn) }}
            </th>
            <td v-for="(value, index) in [entry.revenue, entry.netIncome]" :key="index">
              <span v-if="value === null" class="muted">{{ tr('Confidentiel') }}</span>
              <span v-else class="num" :class="{ 'danger-text': value < 0 }">{{
                formatBigEuros(value)
              }}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted small">
        {{ tr('Aucun compte publié : son chiffre d’affaires n’est pas public.') }}
      </p>
      <p class="muted small">
        {{ tr('Lu au registre le {fetchedAt}.', { fetchedAt: formatDate(company.fetchedAt) }) }}
        <button
          class="link"
          type="button"
          :disabled="busy !== null"
          @click="link(company.siren, tr('Chiffres à jour'))"
        >
          {{ tr('Relire le registre') }}
        </button>
      </p>
      <button class="link small" type="button" :disabled="busy !== null" @click="changing = true">
        {{ tr('Ce n’est pas la bonne entreprise') }}
      </button>
    </template>

    <template v-else>
      <p v-if="busy === 'search'" class="text-2" role="status">
        {{ tr('Je lis ses mentions légales et le registre…') }}
      </p>
      <template v-else-if="candidates?.length">
        <p class="text-2">
          {{ tr('Laquelle est la bonne ?') }}
          <template v-if="candidates.some((c) => c.onSite)">{{
            tr('Un site cite aussi son hébergeur ou son agence : vérifie le nom.')
          }}</template>
        </p>
        <ul class="list-plain candidates">
          <li v-for="c in candidates" :key="c.siren">
            <div class="grow">
              <a class="link" :href="registryUrl(c.siren)" target="_blank" rel="noopener noreferrer"
                ><b>{{ c.name }}</b></a
              >
              <span v-if="c.onSite" class="tag ok">{{ tr('Citée sur son site') }}</span>
              <p class="muted small">{{ candidateLine(c) }}</p>
            </div>
            <button
              class="btn sm"
              type="button"
              :disabled="busy !== null"
              :aria-label="
                tr('Choisir {name}, {candidateLine}', {
                  name: c.name,
                  candidateLine: candidateLine(c),
                })
              "
              @click="link(c.siren)"
            >
              {{ tr('Choisir') }}
            </button>
          </li>
        </ul>
      </template>
      <p v-else-if="candidates" class="text-2">
        {{
          tr(
            'Rien trouvé au registre français. Son entreprise porte peut-être un autre nom, ou elle est étrangère.',
          )
        }}
      </p>
      <p v-else class="text-2">
        {{ tr('Son effectif, son chiffre d’affaires et son résultat, quand ils sont publics.') }}
      </p>

      <button
        v-if="!candidates"
        class="btn"
        type="button"
        :disabled="busy !== null"
        @click="search"
      >
        <Icon name="search" :size="16" />{{ tr('Chercher son entreprise') }}
      </button>
      <form class="number" @submit.prevent="link(number)">
        <input
          v-model="number"
          inputmode="numeric"
          maxlength="20"
          :placeholder="tr('Ou son SIRET')"
          :aria-label="tr('SIRET ou SIREN')"
        />
        <button class="btn" type="submit" :disabled="busy !== null || !number.trim()">
          {{ tr('Relier') }}
        </button>
      </form>
      <div v-if="changing" class="row">
        <button class="btn sm ghost" type="button" @click="changing = false">
          {{ tr('Annuler') }}
        </button>
        <button class="btn sm ghost" type="button" :disabled="busy !== null" @click="unlink">
          {{ tr('Retirer l’entreprise') }}
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.company-card {
  display: grid;
  justify-items: start;
  gap: 12px;
}

.section-title {
  margin: 0;
}

.name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

dl,
table,
.candidates,
.number {
  width: 100%;
}

dl {
  display: grid;
  grid-template-columns: minmax(84px, max-content) minmax(0, 1fr);
  gap: 6px 14px;
  font-size: var(--fs-14);
}

dt {
  color: var(--muted);
}

dd {
  overflow-wrap: anywhere;
}

table {
  border-collapse: collapse;
  font-size: var(--fs-14);
}

:is(th, td) {
  padding: 7px 0;
  border-top: 1px solid var(--line);
  font-weight: 400;
  text-align: right;
}

thead th {
  border-top: 0;
  color: var(--muted);
}

th:first-child {
  text-align: left;
}

.candidates li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
}

.candidates li + li {
  border-top: 1px solid var(--line);
}

.candidates .tag {
  margin-left: 8px;
}

.number {
  display: flex;
  gap: 8px;
}

.number input {
  flex: 1;
  min-width: 0;
}
</style>
