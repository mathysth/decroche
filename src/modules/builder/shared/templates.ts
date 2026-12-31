/**
 * Les modules de départ. Du vrai code, le même que celui qu'écrit l'IA : elle lit le modèle « list » comme exemple.
 * `tr` : les textes naissent dans la langue de la personne.
 */
import type { AppFiles } from './app.js';

type Say = (text: string) => string;
export const TEMPLATE_IDS = ['dashboard', 'sheet', 'slides', 'list', 'trade', 'blank'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export interface Template {
  id: TemplateId;
  icon: string;
  name: string;
  about: string;
  files: AppFiles;
}

/** Un texte posé dans du code : ses apostrophes ne ferment pas la chaîne */
const quoted = (text: string) => JSON.stringify(text);
const manifestFile = (manifest: object) => `${JSON.stringify(manifest, null, 2)}\n`;

/** Aucun écran : tout tient dans module.json */
const trade = (tr: Say): AppFiles => ({
  'module.json': manifestFile({
    name: tr('Restaurants'),
    description: tr('Cherche des restaurants et note leurs couverts.'),
    icon: 'binoculars',
    category: 'prospect',
    trade: {
      kinds: [
        {
          id: 'restaurant',
          label: tr('Restaurant'),
          plural: tr('Restaurants'),
          about: tr('sert des repas sur place'),
          usual: true,
          opening: tr('Bonjour, je suis bien au restaurant {name} ?'),
          words: { fr: 'restaurants?|brasseries?', en: 'restaurants?|diners?' },
          sections: ['hours'],
        },
      ],
      fields: [
        {
          key: 'seats',
          label: tr('Couverts'),
          type: 'number',
          ask: tr('Nombre de couverts en salle'),
        },
        {
          key: 'service',
          label: tr('Service'),
          type: 'choice',
          choices: [tr('Midi'), tr('Soir'), tr('Les deux')],
        },
      ],
      examples: [tr('Des brasseries à Lille avec une terrasse')],
      targets: [
        {
          id: 'restaurant',
          label: tr('Restaurants'),
          entityType: 'restaurant',
          naf: [{ code: '56.10A' }],
          osm: ['amenity=restaurant'],
          overture: ['restaurant'],
          foursquare: ['Restaurant'],
        },
      ],
    },
  }),
});

function dashboard(tr: Say): AppFiles {
  return {
    'module.json': manifestFile({
      name: tr('Tableau de bord'),
      description: tr('Les ventes et les appels des derniers mois, en un coup d’œil.'),
      icon: 'chart',
      category: 'manage',
      pages: [{ path: '', label: tr('Tableau de bord'), file: 'pages/Main.vue' }],
      permissions: ['sales:read', 'calls:read'],
    }),
    'pages/Main.vue': `<script setup>
import { computed, ref } from 'vue';
import { Card, Chart, core, DataTable, Grid, money, month, on, Page, Segmented, Stat, today, useAsync } from 'decroche';

const months = ref(6);
/** ${tr('Les derniers mois, du plus ancien au plus récent : « 2026-03 »')} */
const span = computed(() => {
  const [year, last] = today().split('-').map(Number);
  return Array.from({ length: months.value }, (_, at) => {
    const day = new Date(Date.UTC(year, last - months.value + at, 1));
    return day.toISOString().slice(0, 7);
  });
});

const sales = useAsync(() => core.sales.list({ from: \`\${span.value[0]}-01\` }), []);
const calls = useAsync(() => core.calls.list({ from: \`\${span.value[0]}-01\` }), []);
function reload() {
  sales.reload();
  calls.reload();
}
on('sale.changed', reload);
on('call.logged', reload);

const total = (sale) => sale.onceCents + sale.monthlyCents + sale.yearlyCents;
const sold = computed(() => sales.data.value.filter((sale) => sale.soldOn));
const byMonth = computed(() =>
  span.value.map((key) => ({
    month: month(key),
    sold: sold.value.filter((sale) => sale.soldOn.startsWith(key)).reduce((sum, sale) => sum + total(sale), 0),
    calls: calls.data.value.filter((call) => call.at.startsWith(key)).length,
  })),
);
const outcomes = computed(() => {
  const counts = {};
  for (const call of calls.data.value) counts[call.outcomeLabel] = (counts[call.outcomeLabel] ?? 0) + 1;
  return Object.entries(counts).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
});
const signed = computed(() => sold.value.reduce((sum, sale) => sum + total(sale), 0));
const due = computed(() => sales.data.value.reduce((sum, sale) => sum + sale.dueCents, 0));
</script>

<template>
  <Page title=${quoted(tr('Tableau de bord'))}>
    <template #actions>
      <Segmented
        v-model="months"
        label=${quoted(tr('Période'))}
        :options="[
          { value: 3, label: '${tr('3 mois')}' },
          { value: 6, label: '${tr('6 mois')}' },
          { value: 12, label: '${tr('12 mois')}' },
        ]"
        @update:model-value="reload"
      />
    </template>

    <Grid :columns="3" :min="200">
      <Stat label=${quoted(tr('Vendu'))} :value="money(signed)" />
      <Stat label=${quoted(tr('Reste à encaisser'))} :value="money(due)" />
      <Stat label=${quoted(tr('Appels passés'))} :value="calls.data.value.length" />
      <Card title=${quoted(tr('Vendu par mois'))} class="full">
        <Chart type="bar" :rows="byMonth" x="month" :series="[{ key: 'sold', label: '${tr('Vendu')}' }]" format="money" />
      </Card>
      <Card title=${quoted(tr('Appels par mois'))} class="wide">
        <Chart type="line" :rows="byMonth" x="month" :series="[{ key: 'calls', label: '${tr('Appels')}' }]" :height="220" />
      </Card>
      <Card title=${quoted(tr('Ce que donnent les appels'))}>
        <Chart type="donut" :rows="outcomes" x="label" :series="[{ key: 'count', label: '${tr('Appels')}' }]" :height="220" />
      </Card>
    </Grid>

    <Card title=${quoted(tr('Dernières ventes'))}>
      <DataTable
        :rows="sales.data.value.map((sale) => ({ ...sale, total: total(sale) }))"
        :columns="[
          { key: 'clientName', label: '${tr('Client')}' },
          { key: 'soldOn', label: '${tr('Vendu le')}', format: 'date' },
          { key: 'statusLabel', label: '${tr('État')}' },
          { key: 'total', label: '${tr('Montant')}', format: 'money' },
        ]"
        :page-size="10"
        empty=${quoted(tr('Aucune vente sur la période.'))}
      />
    </Card>
  </Page>
</template>
`,
  };
}

/** Un tableur ou une présentation : une liste de documents, puis celui qu'on ouvre, enregistré tout seul */
function documents(
  tr: Say,
  kind: {
    name: string;
    about: string;
    icon: string;
    add: string;
    untitled: string;
    empty: string;
    component: 'Sheet' | 'Slides';
    start: string;
  },
): AppFiles {
  return {
    'module.json': manifestFile({
      name: kind.name,
      description: kind.about,
      icon: kind.icon,
      category: 'manage',
      pages: [
        { path: '', label: kind.name, file: 'pages/List.vue' },
        { path: 'doc', label: kind.untitled, file: 'pages/Document.vue', menu: false },
      ],
    }),
    'pages/List.vue': `<script setup>
import { core, DataTable, Empty, Icon, Menu, Page, useAsync } from 'decroche';

const { data: docs, loading, reload } = useAsync(() => core.data.list({ collection: 'docs', sort: 'updatedAt', desc: true }), []);

async function create() {
  const doc = await core.data.create({
    collection: 'docs',
    data: { title: ${quoted(kind.untitled)}, content: ${kind.start} },
  });
  await core.ui.go({ to: \`doc/\${doc.id}\` });
}
async function remove(doc) {
  const yes = await core.ui.confirm({ title: \`${tr('Supprimer « {title} » ?').replace('{title}', '${doc.title}')}\`, danger: true });
  if (!yes) return;
  await core.data.remove({ collection: 'docs', id: doc.id });
  await reload();
}
</script>

<template>
  <Page title=${quoted(kind.name)}>
    <template v-if="docs.length" #actions>
      <button type="button" class="btn primary" @click="create"><Icon name="plus" :size="17" />${kind.add}</button>
    </template>
    <DataTable
      v-if="docs.length"
      :rows="docs"
      :columns="[
        { key: 'title', label: '${tr('Titre')}' },
        { key: 'updatedAt', label: '${tr('Modifié')}', format: 'datetime' },
      ]"
      searchable
      @open="(doc) => core.ui.go({ to: \`doc/\${doc.id}\` })"
    >
      <template #actions="{ row }">
        <Menu
          :items="[{ key: 'remove', label: '${tr('Supprimer')}', icon: 'trash', danger: true }]"
          icon="more"
          button-class="btn ghost icon"
          :aria-label="row.title"
          @select="remove(row)"
        />
      </template>
    </DataTable>
    <Empty v-else-if="!loading" title=${quoted(kind.empty)}>
      <button type="button" class="btn primary" @click="create"><Icon name="plus" :size="17" />${kind.add}</button>
    </Empty>
  </Page>
</template>
`,
    'pages/Document.vue': `<script setup>
import { ref, watch } from 'vue';
import { core, Page, ${kind.component}, usePlace } from 'decroche';

const place = usePlace();
const id = Number(place.value.rest[0]);
const doc = ref(null);
const problem = ref('');
core.data.get({ collection: 'docs', id }).then(
  (found) => (doc.value = found),
  (error) => (problem.value = error.message),
);

/** ${tr('Enregistré tout seul, un instant après la dernière frappe')} */
let timer;
const state = ref('');
watch(
  doc,
  (now, before) => {
    if (!before) return;
    clearTimeout(timer);
    state.value = ${quoted(tr('Enregistrement…'))};
    timer = setTimeout(async () => {
      try {
        await core.data.update({ collection: 'docs', id, data: { title: now.title, content: now.content } });
        state.value = ${quoted(tr('Enregistré'))};
      } catch (error) {
        state.value = error.message;
      }
    }, 600);
  },
  { deep: true },
);
</script>

<template>
  <Page v-if="doc" v-model:title="doc.title" :text="problem || state" back="">
    <${kind.component} v-model="doc.content" />
  </Page>
  <Page v-else :text="problem" back="" />
</template>
`,
  };
}

function list(tr: Say): AppFiles {
  const step = (key: string, label: string) => `  { value: '${key}', label: ${quoted(label)} },`;
  return {
    'module.json': manifestFile({
      name: tr('Chantiers'),
      description: tr('Ce qui est promis à chaque client, et où ça en est.'),
      icon: 'briefcase',
      category: 'follow',
      pages: [{ path: '', label: tr('Chantiers'), file: 'Main.vue' }],
      client: { label: tr('Chantiers'), file: 'Client.vue' },
      permissions: ['clients:read'],
      events: [{ name: 'done', about: tr('Un chantier est terminé.') }],
    }),
    'steps.js': `export const STEPS = [
${step('todo', tr('À faire'))}
${step('doing', tr('En cours'))}
${step('done', tr('Terminé'))}
];
export const stepLabel = (key) => STEPS.find(({ value }) => value === key)?.label ?? '';

/** ${tr('Change l’étape, et prévient les autres modules quand c’est fini')} */
export async function moveTo(core, job, step) {
  await core.data.update({ collection: 'jobs', id: job.id, data: { step } });
  if (step === 'done') await core.events.emit({ name: 'done', clientId: job.clientId, data: { title: job.title } });
}
`,
    'JobDialog.vue': `<script setup>
import { reactive } from 'vue';
import { core, Dialog, Field, Select } from 'decroche';
import { STEPS } from './steps';

/** job : ${tr('celui qu’on modifie, ou rien pour en créer un')} */
const props = defineProps({ job: Object, client: Object });
const emit = defineEmits(['saved', 'close']);
const form = reactive({
  title: props.job?.title ?? '',
  step: props.job?.step ?? 'todo',
  due: props.job?.due ?? '',
  euros: props.job ? props.job.cents / 100 : null,
  clientId: props.job?.clientId ?? props.client?.id ?? null,
  clientName: props.job?.clientName ?? props.client?.name ?? '',
});

async function pick() {
  const client = await core.ui.pickClient();
  if (client) Object.assign(form, { clientId: client.id, clientName: client.name });
}
async function save() {
  const data = {
    title: form.title.trim(),
    step: form.step,
    due: form.due || null,
    cents: Math.round((form.euros || 0) * 100),
    clientId: form.clientId,
    clientName: form.clientName,
  };
  if (props.job) await core.data.update({ collection: 'jobs', id: props.job.id, data });
  else await core.data.create({ collection: 'jobs', data });
  emit('saved');
}
</script>

<template>
  <Dialog
    :title="job ? ${quoted(tr('Modifier le chantier')).replace(/"/g, "'")} : ${quoted(tr('Nouveau chantier')).replace(/"/g, "'")}"
    submit-label=${quoted(tr('Enregistrer'))}
    :submit="save"
    :disabled="!form.title.trim() || !form.clientId"
    @close="emit('close')"
  >
    <Field label=${quoted(tr('Nom'))}><input v-model="form.title" maxlength="120" /></Field>
    <div class="fields">
      <Field label=${quoted(tr('Étape'))}><Select v-model="form.step" :options="STEPS" /></Field>
      <Field label=${quoted(tr('Pour le'))}><input v-model="form.due" type="date" /></Field>
      <Field label=${quoted(tr('Montant, en euros'))}><input v-model.number="form.euros" type="number" min="0" step="0.01" /></Field>
      <Field v-if="!client" label=${quoted(tr('Client'))}>
        <button type="button" class="btn" @click="pick">{{ form.clientName || ${quoted(tr('Choisir')).replace(/"/g, "'")} }}</button>
      </Field>
    </div>
  </Dialog>
</template>
`,
    'Main.vue': `<script setup>
import { computed, ref } from 'vue';
import { Board, ClientLink, core, DataTable, date, Empty, Icon, money, on, Page, Segmented, useAsync } from 'decroche';
import JobDialog from './JobDialog.vue';
import { moveTo, stepLabel, STEPS } from './steps';

const view = ref('board');
const editing = ref(null);
const { data: jobs, error, loading, reload } = useAsync(() => core.data.list({ collection: 'jobs' }), []);
on('lead.updated', reload);

const rows = computed(() => jobs.value.map((job) => ({ ...job, stepLabel: stepLabel(job.step) })));
const columns = STEPS.map(({ value, label }) => ({ key: value, label }));

async function move(job, step) {
  job.step = step;
  await moveTo(core, job, step);
}
async function saved() {
  editing.value = null;
  await reload();
}
</script>

<template>
  <Page title=${quoted(tr('Chantiers'))}>
    <template #actions>
      <Segmented
        v-model="view"
        label=${quoted(tr('Affichage'))}
        :options="[
          { value: 'board', label: '${tr('Colonnes')}' },
          { value: 'table', label: '${tr('Tableau')}' },
        ]"
      />
      <button type="button" class="btn primary" @click="editing = {}"><Icon name="plus" :size="17" />${tr('Nouveau chantier')}</button>
    </template>

    <p v-if="error" class="notice danger">{{ error }}</p>
    <Empty v-else-if="!loading && !jobs.length" title=${quoted(tr('Aucun chantier'))} text=${quoted(tr('Ajoute le premier : il se verra aussi sur la page de son client.'))} />
    <Board v-else-if="view === 'board'" :items="jobs" :columns="columns" by="step" @move="move">
      <template #default="{ item }">
        <button type="button" class="link" @click="editing = item">{{ item.title }}</button>
        <ClientLink :id="item.clientId" :name="item.clientName" />
        <small class="muted">{{ [item.due && date(item.due), item.cents && money(item.cents)].filter(Boolean).join(', ') }}</small>
      </template>
    </Board>
    <DataTable
      v-else
      :rows="rows"
      :columns="[
        { key: 'title', label: '${tr('Nom')}' },
        { key: 'clientName', label: '${tr('Client')}' },
        { key: 'stepLabel', label: '${tr('Étape')}' },
        { key: 'due', label: '${tr('Pour le')}', format: 'date' },
        { key: 'cents', label: '${tr('Montant')}', format: 'money' },
      ]"
      searchable
      @open="editing = $event"
    >
      <template #clientName="{ row }"><ClientLink :id="row.clientId" :name="row.clientName" /></template>
    </DataTable>

    <JobDialog v-if="editing" :job="editing.id ? editing : undefined" @saved="saved" @close="editing = null" />
  </Page>
</template>
`,
    'Client.vue': `<script setup>
import { ref } from 'vue';
import { core, date, Icon, useAsync, useClient } from 'decroche';
import JobDialog from './JobDialog.vue';
import { stepLabel } from './steps';

const client = useClient();
const editing = ref(null);
const { data: jobs, reload } = useAsync(() => core.data.list({ collection: 'jobs', clientId: client.value.id }), []);
async function saved() {
  editing.value = null;
  await reload();
}
</script>

<template>
  <ul v-if="jobs.length" class="cells">
    <li v-for="job in jobs" :key="job.id" class="cell">
      <div class="label">
        <button type="button" class="link" @click="editing = job">{{ job.title }}</button>
        <small v-if="job.due">{{ date(job.due) }}</small>
      </div>
      <span class="muted">{{ stepLabel(job.step) }}</span>
    </li>
  </ul>
  <button type="button" class="btn sm" @click="editing = {}"><Icon name="plus" :size="16" />${tr('Nouveau chantier')}</button>
  <JobDialog v-if="editing" :job="editing.id ? editing : undefined" :client="client" @saved="saved" @close="editing = null" />
</template>
`,
  };
}

function blank(tr: Say): AppFiles {
  return {
    'module.json': manifestFile({
      name: tr('Mon module'),
      description: '',
      icon: 'grid',
      pages: [{ path: '', label: tr('Mon module'), file: 'pages/Main.vue' }],
      permissions: [],
    }),
    'pages/Main.vue': `<script setup>
import { Empty, Page } from 'decroche';
</script>

<template>
  <Page title=${quoted(tr('Mon module'))}>
    <Empty title=${quoted(tr('Une page vide'))} text=${quoted(tr('Demande ce qu’il te faut, ou écris le code.'))} />
  </Page>
</template>
`,
  };
}

export const templates = (tr: Say): Template[] => [
  {
    id: 'dashboard',
    icon: 'chart',
    name: tr('Tableau de bord'),
    about: tr('Des chiffres et des graphiques sur tes ventes et tes appels.'),
    files: dashboard(tr),
  },
  {
    id: 'sheet',
    icon: 'table',
    name: tr('Tableur'),
    about: tr('Des feuilles de calcul avec des formules, comme Excel.'),
    files: documents(tr, {
      name: tr('Tableur'),
      about: tr('Des feuilles de calcul avec des formules, comme Excel.'),
      icon: 'table',
      add: tr('Nouvelle feuille'),
      untitled: tr('Feuille sans titre'),
      empty: tr('Aucune feuille'),
      component: 'Sheet',
      start: '{ cells: {} }',
    }),
  },
  {
    id: 'slides',
    icon: 'image',
    name: tr('Présentations'),
    about: tr('Des diapos à montrer en plein écran ou en PDF, comme PowerPoint.'),
    files: documents(tr, {
      name: tr('Présentations'),
      about: tr('Des diapos à montrer en plein écran ou en PDF, comme PowerPoint.'),
      icon: 'image',
      add: tr('Nouvelle présentation'),
      untitled: tr('Présentation sans titre'),
      empty: tr('Aucune présentation'),
      component: 'Slides',
      start: `[{ id: 'one', layout: 'title', title: ${quoted(tr('Présentation sans titre'))}, text: '' }]`,
    }),
  },
  {
    id: 'list',
    icon: 'briefcase',
    name: tr('Suivi par client'),
    about: tr('Une liste en colonnes, un formulaire, et un bloc sur la page de chaque client.'),
    files: list(tr),
  },
  {
    id: 'trade',
    icon: 'binoculars',
    name: tr('Un métier'),
    about: tr(
      'Un type de clients à chercher, ce que tu notes sur eux et où les trouver. À adapter au tien.',
    ),
    files: trade(tr),
  },
  {
    id: 'blank',
    icon: 'plus',
    name: tr('Page vide'),
    about: tr('Rien d’écrit : tu pars du code ou d’une demande.'),
    files: blank(tr),
  },
];
/** Montré à l'IA */
export const exampleFiles = (): AppFiles => list((text) => text);
