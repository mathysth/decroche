<script setup lang="ts">
/** L'aperçu : le vrai module, avec les vraies données, avant que l'équipe le voie */
import { computed, onUnmounted, ref, watch } from 'vue';

import { EmptyState, Icon, PickClientDialog, UiSelect } from '../../../../sdk/components';
import { isReadOnly, leadName, leads, tr } from '../../../../sdk/ui';

import { aiReady, contextOf, draftSettings, findPage, permissionText } from '../apps';
import ModuleFrame, { type FrameProblem } from '../ModuleFrame.vue';
import type { Editor } from './editor';
import LiveCode from './LiveCode.vue';
import SecretsDialog from './SecretsDialog.vue';

const props = defineProps<{ editor: Editor }>();
const { id, draft, live, turns, ask, address, grant, checking, seen, codeFirst } = props.editor;

const manifest = computed(() => draft.value?.manifest ?? null);
/** Pendant une erreur de frappe, on garde le dernier qui marchait */
const code = ref(draft.value?.code ?? null);
watch(draft, (next) => {
  if (next?.code && JSON.stringify(next.code) !== JSON.stringify(code.value))
    code.value = next.code;
});

/* ---- Ce qu'on regarde ---- */
const CLIENT = 'client';
/** « detail/12 », comme dans l'adresse ; `client` : le bloc chez un client */
const place = ref(manifest.value?.pages.length === 0 && manifest.value.client ? CLIENT : '');
const views = computed(() => [
  // Une page qui s'ouvre depuis une autre n'a rien à montrer toute seule
  ...(manifest.value?.pages ?? [])
    .filter(({ menu }) => menu !== false)
    .map(({ path, label }) => ({ value: path, label })),
  ...(manifest.value?.client ? [{ value: CLIENT, label: tr('Chez un client') }] : []),
]);
const found = computed(() =>
  findPage(manifest.value?.pages ?? [], place.value.split('?')[0]!.split('/').filter(Boolean)),
);
const onClient = computed(() => place.value === CLIENT && !!manifest.value?.client);
/** Un onglet entier a la place d'une page */
const onTab = computed(() => onClient.value && !!manifest.value?.client?.tab);
const shownView = computed(() => (onClient.value ? CLIENT : (found.value?.page.path ?? '')));

const clientId = ref<number | null>(leads.value[0]?.id ?? null);
const client = computed(() => {
  const lead = leads.value.find((other) => other.id === clientId.value);
  return lead ? { id: lead.id, name: leadName(lead) } : null;
});
const picking = ref(false);

const context = computed(() =>
  contextOf(id, {
    view: onClient.value ? CLIENT : `page:${found.value?.page.path ?? ''}`,
    rest: onClient.value ? [] : (found.value?.rest ?? []),
    query: Object.fromEntries(new URLSearchParams(place.value.split('?')[1] ?? '')),
    client: onClient.value ? client.value : null,
    tab: onTab.value,
    settings: draftSettings(id, manifest.value),
    editable: false,
  }),
);

const missing = computed(() => draft.value?.missing ?? null);
const wanted = computed(() =>
  missing.value
    ? [
        // Lire marche déjà dans l'aperçu : c'est un administrateur qui regarde
        ...missing.value.permissions.filter((right) => !isReadOnly(right)).map(permissionText),
        ...missing.value.hosts.map((host) => tr('Parler au site {host}', { host })),
      ]
    : [],
);

/* ---- Une erreur en marche ---- */
const problem = ref<FrameProblem | null>(null);
/** The page is drawn and has finished asking for its data */
const settled = ref(false);
watch(code, () => {
  problem.value = null;
  settled.value = false;
});
function onProblem(found: FrameProblem): void {
  // Something it is not allowed to do yet: the notice above asks for it
  if (found.status === 403 && wanted.value.length) return;
  // The same error often comes twice, from the core then from the page: the first one says more
  if (problem.value?.message !== found.message) problem.value = found;
}
const problemText = computed(() => {
  const found = problem.value;
  return found && `${found.message}${found.where ? ` (${found.where})` : ''}`;
});
const framed = computed(() => !!code.value && (!!views.value.length || onClient.value));
/** What the AI has been told already: it had its chance to fix it */
const told = new Set<string>();
// After the drawing: a new code has had the time to forget what the previous one did
watch(
  [checking, problem, settled, framed],
  () => {
    if (checking.value === null) return;
    const page = onClient.value
      ? tr('Chez un client')
      : (found.value?.page.label ?? manifest.value?.name ?? null);
    if (problemText.value) {
      told.add(problemText.value);
      seen(problemText.value, page);
    } else if (!framed.value) seen(null, null);
    else if (settled.value) seen(null, page);
  },
  { flush: 'post' },
);
/** L'IA corrige toute seule ce qu'elle vient d'écrire, deux fois au plus : au-delà, c'est à toi de dire */
const MAX_REPAIRS = 2;
const repairable = computed(() => aiReady.value && !live.value && !wanted.value.length);
const repair = () => ask(problemText.value!, true);
/** Écrit pendant que cette page est ouverte : on ne dépense rien pour un module qu'on vient juste d'ouvrir */
let wrote = false;
watch(live, (now, before) => {
  if (before && !now) wrote = true;
});
/** Tout ce qui casse dans les quelques secondes après l'écriture vient d'elle */
let timer = 0;
watch([problem, live], ([found]) => {
  window.clearTimeout(timer);
  if (!found || live.value || !wrote || told.has(problemText.value!)) return;
  const repairs = [...turns.value].reverse().findIndex((turn) => !turn.repair);
  const last = turns.value.at(-1);
  if (repairs < 0 || repairs >= MAX_REPAIRS || last?.state !== 'done') return;
  // It asks something, or found nothing to change: saying it again would only cost more
  if (
    last.questions.length ||
    (last.repair && !last.steps.some((step) => step.startsWith('write')))
  )
    return;
  timer = window.setTimeout(() => repairable.value && problem.value && void repair(), 600);
});
onUnmounted(() => window.clearTimeout(timer));

/** Un module peut n'être qu'un métier : des types de clients, sans rien à montrer ici */
const tradeOnly = computed(() => !views.value.length && !!manifest.value?.trade);
const emptySecrets = computed(() => (draft.value?.secrets ?? []).filter(({ set }) => !set));
const asking = ref(false);
</script>

<template>
  <section class="preview" :aria-label="tr('Aperçu')">
    <header v-if="views.length > 1 || onClient">
      <UiSelect
        v-if="views.length > 1"
        :model-value="shownView"
        :options="views"
        size="sm"
        variant="pill"
        :aria-label="tr('Page à regarder')"
        @update:model-value="place = $event"
      />
      <button v-if="onClient" type="button" class="btn sm" @click="picking = true">
        <Icon name="user" :size="16" />{{ client?.name ?? tr('Choisir un client') }}
      </button>
    </header>

    <div v-if="wanted.length && code && !live" class="notice">
      <Icon name="info" :size="18" />
      <span>{{ tr('Pour marcher, il demande : {rights}.', { rights: wanted.join(', ') }) }}</span>
      <button type="button" class="btn sm" @click="grant">{{ tr('Accepter') }}</button>
    </div>
    <div v-if="emptySecrets.length && !live" class="notice">
      <Icon name="info" :size="18" />
      <span>{{
        tr('Il lui manque : {names}.', { names: emptySecrets.map(({ label }) => label).join(', ') })
      }}</span>
      <button type="button" class="btn sm" @click="asking = true">{{ tr('Remplir') }}</button>
    </div>
    <div v-if="problem && !live" class="notice danger" role="alert">
      <Icon name="alert" :size="18" />
      <span>{{ problem.message }}</span>
      <button v-if="repairable" type="button" class="btn sm" @click="repair">
        {{ tr('Corriger avec l’IA') }}
      </button>
    </div>

    <LiveCode v-if="live?.file && codeFirst" :editor="editor" />
    <div v-else class="screen" :class="{ card: onClient && !onTab }">
      <ModuleFrame
        v-if="framed"
        :id="id"
        preview
        :fit="onClient && !onTab"
        :title="tr('Aperçu')"
        :code="code!"
        :context="context"
        :address="address"
        @go="place = $event"
        @error="onProblem"
        @settled="settled = true"
      />
      <EmptyState
        v-else-if="!live"
        :title="tradeOnly ? tr('Il décrit un métier') : tr('Rien à montrer pour l’instant')"
        :text="
          draft?.errors.length
            ? tr('Il reste une erreur dans le code.')
            : tradeOnly
              ? tr(
                  'Ses types de clients et ses champs apparaissent dans les fiches et dans Trouver, une fois en ligne.',
                )
              : tr('Ce module n’a pas encore de page.')
        "
      />
      <p v-else class="muted wait">
        {{ tr('L’aperçu arrive dès que la première page est prête.') }}
      </p>
    </div>

    <PickClientDialog
      v-if="picking"
      :title="tr('Chez quel client ?')"
      @pick="
        clientId = $event.id;
        picking = false;
      "
      @close="picking = false"
    />
    <SecretsDialog v-if="asking" :editor="editor" @close="asking = false" />
  </section>
</template>

<style scoped>
.preview {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

header {
  display: flex;
  flex: none;
  gap: var(--s2);
  padding: var(--s3) var(--s4) 0;
}

.notice {
  display: flex;
  flex: none;
  align-items: center;
  margin: var(--s3) var(--s4) 0;
}

.notice > span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.screen {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

/* La largeur d'un bloc sur la page d'un client */
.screen.card {
  flex: none;
  width: min(620px, calc(100% - 2 * var(--s4)));
  max-height: calc(100% - 80px);
  margin: var(--s5) auto;
  overflow-y: auto;
}

.wait {
  margin: auto;
  padding: var(--s6);
  text-align: center;
}
</style>
