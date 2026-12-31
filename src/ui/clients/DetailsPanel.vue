<script setup lang="ts">
/**
 * Ce qu'on sait d'un client, à côté de la conversation : ses coordonnées, ce qu'on veut lui vendre, où il est
 * déjà. Tout se change sur place et s'enregistre en quittant le champ. Le reste s'ouvre d'un clic.
 */
import { formatter } from '../../shared/base';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { currentLocale, tr, trServer } from '../../shared/i18n';
import { instagramHref, safeUrl } from '../../shared/safe-url';
import { contactNameOf } from '../../shared/contacts';
import type { SalesPlan } from '../../shared/sales';
import type { LeadDetail, LeadRecord } from '../../shared/types';
import { api } from '../api';
import CompanyCard from '../components/CompanyCard.vue';
import Icon from '../components/Icon.vue';
import InlineText from '../components/InlineText.vue';
import LeadTags from '../components/lead/LeadTags.vue';
import OtherWebsites from '../components/OtherWebsites.vue';
import { useLead } from '../components/panel/context';
import ProductFieldsBlock from '../components/panel/ProductFieldsBlock.vue';
import PhotoTile from '../components/PhotoTile.vue';
import PhotoViewer from '../components/PhotoViewer.vue';
import SalesPlanPicker from '../components/sales/SalesPlanPicker.vue';
import UiSelect from '../components/ui/UiSelect.vue';
import { confirmAction, copyContact, toast } from '../feedback';
import { formatDate, formatMoney } from '../format';
import { leadName, pageLabel, SOURCE_LABELS, sourceKind } from '../leads';
import LeadBlocks from '../modules/LeadBlocks.vue';
import { leadOrigin, photoMarks } from '../modules/registry';
import { allLeadPhotos, recordPhotos, viewerPhotos } from '../photos';
import { accountOptions, isAdmin, loadAccountOptions } from '../session';
import { DESCRIBED, infoCards } from './blocks';
import { infoSections } from './info-sections';
import { phonesOf, type Phone } from './phones';
import { confirmRewrite } from './several';

const ctx = useLead();
const { act, busy } = ctx;
const lead = computed(() => ctx.lead.value as LeadDetail);
const path = computed(() => `/leads/${lead.value.id}`);
const locked = computed(() => busy.value !== null);
const count = (value: number) => formatter(currentLocale()).number(value);

/** Fiche renvoyée par un composant qui parle lui-même au serveur */
function apply(detail: unknown): void {
  void act('details', async () => detail as LeadDetail);
}

/* ---- Coordonnées ---------------------------------------------------------------------------------------------------- */
type Field = 'name' | 'website' | 'phone' | 'city';
const save = (field: Field, value: string) =>
  act(field, () => api.patch<LeadDetail>(path.value, { [field]: value }));
/** L'une après l'autre : la fiche part entière, chaque correction reprend celle que la précédente a laissée */
let queue: Promise<unknown> = Promise.resolve();
const saveRecord = (changes: Partial<LeadRecord>) =>
  (queue = queue.then(() =>
    act('record', () =>
      api.put<LeadDetail>(`${path.value}/record`, { ...lead.value.record, ...changes }),
    ),
  ));

const phones = computed(() => phonesOf(lead.value));
/** Un numéro de plus ne remplace jamais celui qu'on avait */
function addPhone(value: string): void {
  const { phone, record } = lead.value;
  if (!phone) void save('phone', value);
  else if (record) void saveRecord({ phones: [...record.phones, value] });
  else void save('phone', `${phone}, ${value}`);
}
/** À qui est ce numéro ou cette adresse : le nom suit partout où on le lit */
const nameContact = (contact: string, name: string) =>
  act('contact-name', () =>
    api.put<LeadDetail>(`${path.value}/contact-names`, { contact, name: name || null }),
  );
async function removePhone(phone: Phone): Promise<void> {
  const from = path.value;
  const ok = await confirmAction({
    title: tr('Retirer le {phone} ?', { phone: phone.label }),
    message: tr('Il ne sera plus proposé à l’appel. Les autres numéros restent.'),
    confirmLabel: tr('Retirer'),
    danger: true,
  });
  if (ok)
    await act('phone', () => api.post<LeadDetail>(`${from}/phones/remove`, { phone: phone.dial }));
}
/** Celle à qui on écrit, puis les autres */
const emails = computed(() => lead.value.emails);
type EmailChange = { add: string } | { remove: string } | { main: string };
const changeEmail = (change: EmailChange, endpoint = `${path.value}/emails`) =>
  act('email', () => api.patch<LeadDetail>(endpoint, change));
async function removeEmail(email: string): Promise<void> {
  const endpoint = `${path.value}/emails`;
  const wasMain = email === emails.value[0];
  if (!(await changeEmail({ remove: email }, endpoint))) return;
  toast(tr('Adresse retirée'), 'ok', undefined, {
    label: tr('Annuler'),
    run: async () => {
      if ((await changeEmail({ add: email }, endpoint)) && wasMain)
        await changeEmail({ main: email }, endpoint);
    },
  });
}
const site = computed(() => safeUrl(lead.value.website ?? lead.value.record?.website));
const instagram = computed(() => instagramHref(lead.value.record?.instagram));
const address = computed(() => lead.value.record?.address ?? null);
const origin = computed(() => leadOrigin(lead.value));
/** Sa page Google Maps trouvée par la recherche, sinon une recherche sur son nom et son adresse */
const map = computed(() => {
  const known = safeUrl(origin.value?.mapsUrl);
  if (known) return known;
  const where = address.value ?? lead.value.city;
  if (!where) return null;
  const query = encodeURIComponent(`${leadName(lead.value)} ${where}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
});

/* ---- Ce qu'on lui vend, ses étiquettes, qui le suit ----------------------------------------------------------------- */
const savePlan = (plan: SalesPlan) =>
  act('sales-plan', () => api.put<LeadDetail>(`${path.value}/sales-plan`, plan));
const saveTags = (tagIds: number[]) =>
  act('tags', () => api.put<LeadDetail>(`${path.value}/tags`, { tagIds }));

if (isAdmin.value && !accountOptions.value.length) void loadAccountOptions().catch(() => undefined);
const people = computed(() => [
  ...accountOptions.value
    .filter(({ id, active }) => active || id === lead.value.assignedUserId)
    .map(({ id, name, active }) => ({
      value: String(id),
      label: active ? name : tr('{name} (désactivé)', { name }),
    })),
  { value: '', label: tr('Personne') },
]);
const assign = (userId: string) =>
  act('assign', async () => {
    await api.post('/leads/assign', {
      ids: [lead.value.id],
      userId: userId ? Number(userId) : null,
    });
    return api.get<LeadDetail>(path.value);
  });

/* ---- Ses pages ------------------------------------------------------------------------------------------------------ */
const reading = computed(
  () => lead.value.jobState === 'queued' || lead.value.jobState === 'running',
);
/* ---- Photos --------------------------------------------------------------------------------------------------------- */
const SHOWN = 6;
const photos = computed(() => {
  const { record, collection } = lead.value;
  return viewerPhotos(allLeadPhotos(record, collection), collection, photoMarks(lead.value));
});
const chosen = computed(() => recordPhotos(lead.value.record).length);
const viewer = ref<number | null>(null);

/* ---- Entreprise et site --------------------------------------------------------------------------------------------- */
/** Écarts entre sa fiche et le registre, tant qu'ils portent sur l'entreprise reliée */
const mismatches = computed(() => {
  const { siretCheck, company } = lead.value;
  return siretCheck && siretCheck.siren === company?.siren ? siretCheck.mismatches : [];
});
async function collect(mode: 'collect' | 'extract'): Promise<void> {
  if (lead.value.record && !(await confirmRewrite(1))) return;
  await act('collect', () => api.post<LeadDetail>(`${path.value}/collect`, { mode }));
}
const collection = computed(() => lead.value.collection);
const route = useRoute();
const router = useRouter();
const body = ref<HTMLElement | null>(null);
const section = computed(() => infoSections.find(({ key }) => key === route.query.section)?.key);

function showSection(key?: (typeof infoSections)[number]['key']): void {
  if (key !== section.value) void router.push({ query: { ...route.query, section: key } });
}

watch(
  section,
  () => {
    if (body.value) body.value.scrollTop = 0;
  },
  { flush: 'post' },
);
</script>

<template>
  <section class="details" :aria-label="tr('Infos sur {name}', { name: leadName(lead) })">
    <nav class="info-links" :aria-label="tr('Infos')">
      <button type="button" class="chip sm" :aria-pressed="!section" @click="showSection()">
        {{ tr('Vue d’ensemble') }}
      </button>
      <button
        v-for="item in infoSections"
        :key="item.key"
        type="button"
        class="chip sm"
        :aria-pressed="section === item.key"
        @click="showSection(item.key)"
      >
        {{ item.label }}
      </button>
    </nav>

    <div ref="body" class="body">
      <template v-if="!section">
        <p v-if="lead.record?.description" class="description">{{ lead.record.description }}</p>
        <div class="overview">
          <template v-for="card in infoCards" :key="card[0]!.key">
            <LeadBlocks v-if="card[0]!.key === DESCRIBED" class="described" />
            <section v-else class="summary-card">
              <template v-for="block in card" :key="block.key">
                <template v-if="block.key === 'contact'">
                  <h2>{{ block.label }}</h2>
                  <dl>
                    <dt>{{ tr('Nom') }}</dt>
                    <dd>
                      <InlineText
                        :value="lead.name"
                        :label="tr('Nom')"
                        :maxlength="120"
                        @save="save('name', $event)"
                      />
                    </dd>
                    <template v-if="lead.record">
                      <dt>{{ tr('Contact') }}</dt>
                      <dd>
                        <InlineText
                          :value="lead.record.contactName"
                          :label="tr('Contact')"
                          :placeholder="tr('Son prénom et son nom')"
                          :maxlength="120"
                          @save="saveRecord({ contactName: $event || null })"
                        />
                      </dd>
                    </template>
                    <dt>{{ tr('Téléphone') }}</dt>
                    <dd>
                      <span v-for="phone in phones" :key="phone.dial" class="line phone-line">
                        <button
                          type="button"
                          class="copy num"
                          :title="tr('Copier')"
                          @click="copyContact('phone', phone.label)"
                        >
                          {{ phone.label }}
                        </button>
                        <InlineText
                          class="whose"
                          :value="phone.name ?? null"
                          :label="tr('À qui est le {contact}', { contact: phone.label })"
                          :placeholder="tr('À qui ?')"
                          :maxlength="80"
                          @save="nameContact(phone.dial, $event)"
                        />
                        <small v-if="phone.hint" class="muted">{{ phone.hint }}</small>
                        <span class="tools">
                          <button
                            type="button"
                            class="quiet"
                            :disabled="locked"
                            :aria-label="tr('Retirer le {phone}', { phone: phone.label })"
                            :title="tr('Retirer ce numéro')"
                            @click="removePhone(phone)"
                          >
                            <Icon name="x" :size="15" />
                          </button>
                        </span>
                      </span>
                      <InlineText
                        :value="null"
                        :label="tr('Ajouter un numéro')"
                        :placeholder="tr('Ajouter un numéro')"
                        :maxlength="60"
                        inputmode="tel"
                        @save="$event && addPhone($event)"
                      />
                    </dd>
                    <dt>{{ tr('E-mail') }}</dt>
                    <dd>
                      <template v-for="(email, index) in emails" :key="email">
                        <span class="line email-line">
                          <button
                            type="button"
                            class="copy"
                            :title="email"
                            @click="copyContact('email', email)"
                          >
                            {{ email }}
                          </button>
                          <InlineText
                            class="whose"
                            :value="contactNameOf(lead, email) ?? null"
                            :label="tr('À qui est le {contact}', { contact: email })"
                            :placeholder="tr('À qui ?')"
                            :maxlength="80"
                            @save="nameContact(email, $event)"
                          />
                          <span class="tools">
                            <button
                              v-if="index"
                              type="button"
                              class="quiet"
                              :disabled="locked"
                              :aria-label="tr('Écrire plutôt à {email}', { email })"
                              :title="tr('Écrire plutôt à cette adresse')"
                              @click="changeEmail({ main: email })"
                            >
                              <Icon name="mail" :size="15" />
                            </button>
                            <button
                              type="button"
                              class="quiet"
                              :disabled="locked"
                              :aria-label="tr('Retirer {email}', { email })"
                              :title="tr('Retirer cette adresse')"
                              @click="removeEmail(email)"
                            >
                              <Icon name="x" :size="15" />
                            </button>
                          </span>
                        </span>
                        <small v-if="!index && emails.length > 1" class="muted main-email">{{
                          tr('Celle à qui on écrit')
                        }}</small>
                      </template>
                      <InlineText
                        :value="null"
                        :label="tr('Ajouter une adresse')"
                        :placeholder="tr('Ajouter une adresse')"
                        :maxlength="254"
                        inputmode="email"
                        @save="$event && changeEmail({ add: $event })"
                      />
                    </dd>
                    <dt>{{ tr('Site') }}</dt>
                    <dd>
                      <InlineText
                        :value="site"
                        :label="tr('Site')"
                        :placeholder="tr('Ajouter son site')"
                        @save="save('website', $event)"
                      >
                        <a
                          v-if="site"
                          :href="site"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="ellipsis"
                          :title="site"
                          >{{ pageLabel(site) }}</a
                        >
                      </InlineText>
                      <OtherWebsites
                        :urls="lead.otherWebsites"
                        :endpoint="`${path}/websites`"
                        :disabled="locked"
                        @changed="apply"
                      />
                    </dd>
                    <template v-if="instagram">
                      <dt>{{ tr('Instagram') }}</dt>
                      <dd class="line">
                        <a
                          :href="instagram"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="ellipsis"
                          >{{ lead.record?.instagram }}</a
                        >
                      </dd>
                    </template>
                    <dt>{{ tr('Ville') }}</dt>
                    <dd>
                      <InlineText
                        :value="lead.city"
                        :label="tr('Ville')"
                        :maxlength="120"
                        @save="save('city', $event)"
                      />
                      <span v-if="address" class="address">{{ address }}</span>
                      <a
                        v-if="map"
                        :href="map"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="link small"
                        >{{ tr('Voir sur la carte') }}</a
                      >
                    </dd>
                  </dl>
                </template>
                <template v-else-if="block.key === 'follow-up'">
                  <h2>{{ block.label }}</h2>
                  <SalesPlanPicker :plan="lead.salesPlan" :disabled="locked" @change="savePlan" />
                  <ProductFieldsBlock />
                  <LeadTags :ids="lead.tagIds" :disabled="locked" @change="saveTags" />
                  <div v-if="isAdmin" class="owner">
                    <span class="muted small">{{ tr('Suivi par') }}</span>
                    <UiSelect
                      :model-value="lead.assignedUserId === null ? '' : String(lead.assignedUserId)"
                      :options="people"
                      variant="pill"
                      size="sm"
                      :aria-label="tr('Suivi par')"
                      :disabled="locked"
                      @change="assign"
                    />
                  </div>
                </template>
                <template v-else-if="block.key === 'photos'">
                  <h2>{{ block.label }}</h2>
                  <div v-if="photos.length" class="thumbs">
                    <PhotoTile
                      v-for="(photo, index) in photos.slice(0, 3)"
                      :key="photo.url"
                      :photo="photo"
                      plain
                      @open="viewer = index"
                    />
                  </div>
                  <button type="button" class="link" @click="showSection('photos')">
                    {{
                      photos.length
                        ? tr('{count} photos', { count: count(photos.length) })
                        : tr('Aucune photo trouvée.')
                    }}
                  </button>
                </template>
                <template v-else-if="block.key === 'company'">
                  <h2>{{ block.label }}</h2>
                  <p v-if="lead.company" class="company-name">{{ lead.company.name }}</p>
                  <button type="button" class="link" @click="showSection('company')">
                    {{ lead.company?.siret || lead.company?.siren || tr('Son entreprise') }}
                  </button>
                </template>
                <template v-else-if="block.key === 'website'">
                  <h2>{{ block.label }}</h2>
                  <button type="button" class="link" @click="showSection('site')">
                    {{
                      collection?.pages.length
                        ? tr(
                            '{pages} {pages:page lue|pages lues}, {photos} {photos:photo|photos}.',
                            {
                              pages: collection.pages.length,
                              photos: collection.photos.length,
                            },
                          )
                        : tr('Pas encore lu.')
                    }}
                  </button>
                </template>
                <component :is="block.component" v-else />
              </template>
            </section>
          </template>
        </div>
        <p class="muted small about">
          {{ tr('Ajouté le {day}.', { day: formatDate(lead.createdAt) }) }}
          <RouterLink v-if="origin" :to="origin.link.to" class="link">{{
            origin.link.label
          }}</RouterLink>
          <span v-else-if="lead.source">{{ SOURCE_LABELS[sourceKind(lead.source)] }}.</span>
          <span v-if="lead.fitScore !== null">{{
            tr('Score {score} sur 100.', { score: lead.fitScore })
          }}</span>
          <span v-if="lead.costUsd">{{
            tr('Lecture et textes : {cost}.', { cost: formatMoney(lead.costUsd) })
          }}</span>
        </p>
      </template>

      <section v-else-if="section === 'photos'" class="detail-block">
        <h2>{{ tr('Ses photos') }}</h2>
        <p v-if="!photos.length" class="muted small">{{ tr('Aucune photo trouvée.') }}</p>
        <template v-else>
          <p class="muted small">
            {{
              tr('{chosen} dans sa fiche, sur {count} trouvées.', {
                chosen: count(chosen),
                count: count(photos.length),
              })
            }}
          </p>
          <div class="photos">
            <PhotoTile
              v-for="(photo, index) in photos.slice(0, SHOWN)"
              :key="photo.url"
              :photo="photo"
              @open="viewer = index"
            />
          </div>
          <button v-if="photos.length > SHOWN" type="button" class="btn sm" @click="viewer = SHOWN">
            {{ tr('Voir les {photos} photos', { photos: count(photos.length) }) }}
          </button>
        </template>
      </section>

      <section v-else-if="section === 'company'" class="detail-block">
        <h2>{{ tr('Son entreprise') }}</h2>
        <CompanyCard flat :company="lead.company" :endpoint="`${path}/company`" @updated="apply" />
        <ul v-if="mismatches.length" class="list-plain small warn-text">
          <li v-for="(mismatch, index) in mismatches" :key="index">{{ trServer(mismatch) }}</li>
        </ul>
      </section>

      <section v-else class="detail-block">
        <h2>{{ tr('Ce que j’ai lu sur son site') }}</h2>
        <p v-if="reading" class="text-2" role="status">
          {{ trServer(lead.jobStep) || tr('Je lis son site, encore un instant…') }}
        </p>
        <template v-else>
          <p v-if="lead.jobError" class="notice danger">{{ trServer(lead.jobError) }}</p>
          <p class="text-2">
            {{
              collection
                ? tr('{pages} {pages:page lue|pages lues}, {photos} {photos:photo|photos}.', {
                    pages: collection.pages.length,
                    photos: collection.photos.length,
                  })
                : lead.website
                  ? tr('Pas encore lu.')
                  : tr('Ajoute son site pour que je le lise.')
            }}
          </p>
          <div class="row">
            <button
              v-if="lead.website"
              type="button"
              class="btn sm"
              :disabled="locked"
              @click="collect('collect')"
            >
              {{ collection ? tr('Relire son site') : tr('Lire son site') }}
            </button>
            <button
              v-if="collection"
              type="button"
              class="btn sm ghost"
              :disabled="locked"
              :title="tr('À partir des pages déjà lues')"
              @click="collect('extract')"
            >
              {{ tr('Refaire sa fiche') }}
            </button>
          </div>
        </template>
        <ul v-if="collection?.pages.length" class="list-plain read">
          <li v-for="page in collection.pages" :key="page.url" class="ellipsis">
            <a
              v-if="safeUrl(page.url)"
              :href="safeUrl(page.url)!"
              class="link"
              target="_blank"
              rel="noopener noreferrer"
              >{{ page.title || pageLabel(page.url) }}</a
            >
            <template v-else>{{ page.title || page.url }}</template>
          </li>
        </ul>
        <p v-if="collection?.errors.length" class="small muted">
          {{ tr('Pages illisibles : {errors}', { errors: collection.errors.join(' ; ') }) }}
        </p>
      </section>
    </div>
    <PhotoViewer v-model:index="viewer" :photos="photos" />
  </section>
</template>

<style scoped>
.details {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--surface);
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  /* Sans ça, la grille écrase la présentation (texte tronqué) au lieu de défiler */
  grid-auto-rows: max-content;
  align-content: start;
  gap: var(--s4);
  min-height: 0;
  padding: 8px clamp(14px, 2.4vw, 36px) 28px;
  overflow-x: clip;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.description {
  display: -webkit-box;
  overflow: hidden;
  color: var(--text-2);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(288px, 100%), 1fr));
  align-items: start;
  gap: var(--s4);
}

.summary-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--s3);
  min-width: 0;
  padding: var(--s4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

/* Le bloc d'un module qui n'a rien à montrer. Il continue de tourner : il peut revenir. */
.summary-card:has(> .nothing) {
  position: absolute;
  visibility: hidden;
}

.summary-card h2,
.detail-block h2 {
  font-size: var(--fs-18);
}

.summary-card > .link,
.summary-card h2,
.company-name {
  overflow-wrap: anywhere;
}

.summary-card > .link {
  justify-self: start;
  text-align: left;
}
/* Blocs modulaires : toute la largeur, avec leurs propres cartes */
.described {
  grid-column: 1 / -1;
}

.summary-card h2:not(:first-child) {
  margin-top: var(--s2);
}
.company-name {
  color: var(--text-2);
}

.thumbs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s2);
}

.detail-block {
  display: grid;
  gap: var(--s4);
  max-width: 1000px;
}

dl {
  display: grid;
  grid-template-columns: 82px minmax(0, 1fr);
  gap: 4px 10px;
}

dt {
  padding-top: 6px;
  color: var(--muted);
  font-size: var(--fs-14);
}

dd {
  display: grid;
  justify-items: start;
  min-width: 0;
}

dd > * {
  min-width: 0;
  max-width: 100%;
}

.line {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  min-height: 32px;
}

.phone-line {
  position: relative;
  flex-wrap: wrap;
  row-gap: 0;
}

.phone-line > .copy,
.phone-line > small {
  min-width: 0;
  overflow-wrap: anywhere;
}

.email-line {
  position: relative;
  flex-wrap: wrap;
  row-gap: 0;
  padding-block: 4px;
}

.email-line .copy {
  min-width: 0;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

/* Le nom se lit avant de composer */
.whose :deep(.text) {
  font-weight: 600;
}

.whose.empty :deep(.text) {
  font-weight: 400;
}

.tools {
  display: flex;
  flex: none;
  gap: 2px;
}

/* À la souris, les boutons se posent sur la fin de l'adresse : elle garde toute la largeur */
@media (hover: hover) {
  .tools {
    position: absolute;
    right: 0;
    background: var(--surface);
    opacity: 0;
    pointer-events: none;
  }

  .line:hover .tools,
  .tools:focus-within {
    opacity: 1;
    pointer-events: auto;
  }
}

.main-email {
  display: block;
  margin-bottom: 4px;
  font-size: var(--fs-13);
}

.line small {
  font-size: var(--fs-13);
}

.copy,
.quiet {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.copy:hover,
dd a:not(.link):hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

dd a:not(.link) {
  color: inherit;
}

.quiet {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: var(--muted);
  opacity: 0;
}

.quiet:hover {
  background: var(--btn-bg);
  color: var(--text);
}

.line:hover .quiet,
.quiet:focus-visible {
  opacity: 1;
}

.address {
  color: var(--text-2);
  font-size: var(--fs-14);
  overflow-wrap: anywhere;
}

.owner {
  display: grid;
  justify-items: start;
  gap: 6px;
}

.photos {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: var(--s3);
}

.read {
  display: grid;
  gap: 4px;
  font-size: var(--fs-14);
}

.read a {
  color: var(--text-2);
}

.about {
  display: flex;
  flex-wrap: wrap;
  gap: 0 5px;
  line-height: 1.6;
}

@media (hover: none) {
  .quiet {
    opacity: 1;
  }
}

@media (max-width: 860px) {
  /* 44 px au doigt */
  dl {
    grid-template-columns: 96px minmax(0, 1fr);
  }

  dt {
    padding-top: 11px;
  }

  .line,
  .copy {
    min-height: 44px;
  }

  .quiet {
    width: 44px;
    height: 44px;
  }
}
.info-links {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: var(--s2);
  padding: var(--s4) clamp(14px, 2.4vw, 36px) 10px;
}
</style>
