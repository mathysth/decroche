/**
 * The starter modules. Real code, the same as what the AI writes: it reads the “list” template as an example. `tr`: the
 * texts are born in the person's language.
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

/** A text placed in code: its apostrophes don't close the string */
const quoted = (text: string) => JSON.stringify(text);
const manifestFile = (manifest: object) => `${JSON.stringify(manifest, null, 2)}\n`;

/** No screen: everything fits in module.json */
const trade = (tr: Say): AppFiles => ({
  'module.json': manifestFile({
    name: tr('Restaurants'),
    description: tr('Looks for restaurants and notes their seats.'),
    icon: 'binoculars',
    category: 'prospect',
    trade: {
      kinds: [
        {
          id: 'restaurant',
          label: tr('Restaurant'),
          plural: tr('Restaurants'),
          about: tr('serves meals on site'),
          usual: true,
          opening: tr('Hi, is this {name}, the restaurant?'),
          words: { fr: 'restaurants?|brasseries?', en: 'restaurants?|diners?' },
          sections: ['hours'],
        },
      ],
      fields: [
        {
          key: 'seats',
          label: tr('Seats'),
          type: 'number',
          ask: tr('Number of seats in the dining room'),
        },
        {
          key: 'service',
          label: tr('Service'),
          type: 'choice',
          choices: [tr('Lunch'), tr('Dinner'), tr('Both')],
        },
      ],
      examples: [tr('Bistros in Melbourne with outdoor seating')],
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
      name: tr('Dashboard'),
      description: tr('Sales and calls of the last months, at a glance.'),
      icon: 'chart',
      category: 'manage',
      pages: [{ path: '', label: tr('Dashboard'), file: 'pages/Main.vue' }],
      permissions: ['sales:read', 'calls:read'],
    }),
    'pages/Main.vue': `<script setup>
import { computed, ref } from 'vue';
import { Card, Chart, core, DataTable, Grid, money, month, on, Page, Segmented, Stat, today, useAsync } from 'decroche';

const months = ref(6);
/** ${tr('The last months, oldest first: “2026-03”')} */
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
  <Page title=${quoted(tr('Dashboard'))}>
    <template #actions>
      <Segmented
        v-model="months"
        label=${quoted(tr('Period'))}
        :options="[
          { value: 3, label: '${tr('3 months')}' },
          { value: 6, label: '${tr('6 months')}' },
          { value: 12, label: '${tr('12 months')}' },
        ]"
        @update:model-value="reload"
      />
    </template>

    <Grid :columns="3" :min="200">
      <Stat label=${quoted(tr('Sold'))} :value="money(signed)" />
      <Stat label=${quoted(tr('Still to collect'))} :value="money(due)" />
      <Stat label=${quoted(tr('Calls made'))} :value="calls.data.value.length" />
      <Card title=${quoted(tr('Sold per month'))} class="full">
        <Chart type="bar" :rows="byMonth" x="month" :series="[{ key: 'sold', label: '${tr('Sold')}' }]" format="money" />
      </Card>
      <Card title=${quoted(tr('Calls per month'))} class="wide">
        <Chart type="line" :rows="byMonth" x="month" :series="[{ key: 'calls', label: '${tr('Calls')}' }]" :height="220" />
      </Card>
      <Card title=${quoted(tr('How calls turn out'))}>
        <Chart type="donut" :rows="outcomes" x="label" :series="[{ key: 'count', label: '${tr('Calls')}' }]" :height="220" />
      </Card>
    </Grid>

    <Card title=${quoted(tr('Latest sales'))}>
      <DataTable
        :rows="sales.data.value.map((sale) => ({ ...sale, total: total(sale) }))"
        :columns="[
          { key: 'clientName', label: '${tr('Client')}' },
          { key: 'soldOn', label: '${tr('Sold on')}', format: 'date' },
          { key: 'statusLabel', label: '${tr('Status')}' },
          { key: 'total', label: '${tr('Amount')}', format: 'money' },
        ]"
        :page-size="10"
        empty=${quoted(tr('No sale over this period.'))}
      />
    </Card>
  </Page>
</template>
`,
  };
}

/** A spreadsheet or a presentation: a list of documents, then the one you open, saved automatically */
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
  const yes = await core.ui.confirm({ title: \`${tr('Delete “{title}”?').replace('{title}', '${doc.title}')}\`, danger: true });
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
        { key: 'title', label: '${tr('Heading')}' },
        { key: 'updatedAt', label: '${tr('Changed')}', format: 'datetime' },
      ]"
      searchable
      @open="(doc) => core.ui.go({ to: \`doc/\${doc.id}\` })"
    >
      <template #actions="{ row }">
        <Menu
          :items="[{ key: 'remove', label: '${tr('Delete')}', icon: 'trash', danger: true }]"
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

/** ${tr('Saved on its own, a moment after the last keystroke')} */
let timer;
const state = ref('');
watch(
  doc,
  (now, before) => {
    if (!before) return;
    clearTimeout(timer);
    state.value = ${quoted(tr('Saving…'))};
    timer = setTimeout(async () => {
      try {
        await core.data.update({ collection: 'docs', id, data: { title: now.title, content: now.content } });
        state.value = ${quoted(tr('Saved'))};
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
      name: tr('Job sites'),
      description: tr('What was promised to each client, and where it stands.'),
      icon: 'briefcase',
      category: 'follow',
      pages: [{ path: '', label: tr('Job sites'), file: 'Main.vue' }],
      client: { label: tr('Job sites'), file: 'Client.vue' },
      permissions: ['clients:read'],
      events: [{ name: 'done', about: tr('A job is done.') }],
    }),
    'steps.js': `export const STEPS = [
${step('todo', tr('To do'))}
${step('doing', tr('In progress'))}
${step('done', tr('Done'))}
];
export const stepLabel = (key) => STEPS.find(({ value }) => value === key)?.label ?? '';

/** ${tr('Changes the step, and tells the other modules when it is done')} */
export async function moveTo(core, job, step) {
  await core.data.update({ collection: 'jobs', id: job.id, data: { step } });
  if (step === 'done') await core.events.emit({ name: 'done', clientId: job.clientId, data: { title: job.title } });
}
`,
    'JobDialog.vue': `<script setup>
import { reactive } from 'vue';
import { core, Dialog, Field, Select } from 'decroche';
import { STEPS } from './steps';

/** job : ${tr('the one being edited, or nothing to create one')} */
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
    :title="job ? ${quoted(tr('Edit the job')).replace(/"/g, "'")} : ${quoted(tr('New job')).replace(/"/g, "'")}"
    submit-label=${quoted(tr('Save'))}
    :submit="save"
    :disabled="!form.title.trim() || !form.clientId"
    @close="emit('close')"
  >
    <Field label=${quoted(tr('Name'))}><input v-model="form.title" maxlength="120" /></Field>
    <div class="fields">
      <Field label=${quoted(tr('Step'))}><Select v-model="form.step" :options="STEPS" /></Field>
      <Field label=${quoted(tr('Due'))}><input v-model="form.due" type="date" /></Field>
      <Field label=${quoted(tr('Amount, in euros'))}><input v-model.number="form.euros" type="number" min="0" step="0.01" /></Field>
      <Field v-if="!client" label=${quoted(tr('Client'))}>
        <button type="button" class="btn" @click="pick">{{ form.clientName || ${quoted(tr('Choose')).replace(/"/g, "'")} }}</button>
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
  <Page title=${quoted(tr('Job sites'))}>
    <template #actions>
      <Segmented
        v-model="view"
        label=${quoted(tr('Display'))}
        :options="[
          { value: 'board', label: '${tr('Columns')}' },
          { value: 'table', label: '${tr('Table')}' },
        ]"
      />
      <button type="button" class="btn primary" @click="editing = {}"><Icon name="plus" :size="17" />${tr('New job')}</button>
    </template>

    <p v-if="error" class="notice danger">{{ error }}</p>
    <Empty v-else-if="!loading && !jobs.length" title=${quoted(tr('No jobs'))} text=${quoted(tr('Add the first one: it will also show on its client’s page.'))} />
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
        { key: 'title', label: '${tr('Name')}' },
        { key: 'clientName', label: '${tr('Client')}' },
        { key: 'stepLabel', label: '${tr('Step')}' },
        { key: 'due', label: '${tr('Due')}', format: 'date' },
        { key: 'cents', label: '${tr('Amount')}', format: 'money' },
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
  <button type="button" class="btn sm" @click="editing = {}"><Icon name="plus" :size="16" />${tr('New job')}</button>
  <JobDialog v-if="editing" :job="editing.id ? editing : undefined" :client="client" @saved="saved" @close="editing = null" />
</template>
`,
  };
}

function blank(tr: Say): AppFiles {
  return {
    'module.json': manifestFile({
      name: tr('My module'),
      description: '',
      icon: 'grid',
      pages: [{ path: '', label: tr('My module'), file: 'pages/Main.vue' }],
      permissions: [],
    }),
    'pages/Main.vue': `<script setup>
import { Empty, Page } from 'decroche';
</script>

<template>
  <Page title=${quoted(tr('My module'))}>
    <Empty title=${quoted(tr('An empty page'))} text=${quoted(tr('Ask for what you need, or write the code.'))} />
  </Page>
</template>
`,
  };
}

export const templates = (tr: Say): Template[] => [
  {
    id: 'dashboard',
    icon: 'chart',
    name: tr('Dashboard'),
    about: tr('Numbers and charts about your sales and calls.'),
    files: dashboard(tr),
  },
  {
    id: 'sheet',
    icon: 'table',
    name: tr('Spreadsheet'),
    about: tr('Sheets with formulas, like Excel.'),
    files: documents(tr, {
      name: tr('Spreadsheet'),
      about: tr('Sheets with formulas, like Excel.'),
      icon: 'table',
      add: tr('New sheet'),
      untitled: tr('Untitled sheet'),
      empty: tr('No sheets'),
      component: 'Sheet',
      start: '{ cells: {} }',
    }),
  },
  {
    id: 'slides',
    icon: 'image',
    name: tr('Presentations'),
    about: tr('Slides to show full screen or as a PDF, like PowerPoint.'),
    files: documents(tr, {
      name: tr('Presentations'),
      about: tr('Slides to show full screen or as a PDF, like PowerPoint.'),
      icon: 'image',
      add: tr('New presentation'),
      untitled: tr('Untitled presentation'),
      empty: tr('No presentations'),
      component: 'Slides',
      start: `[{ id: 'one', layout: 'title', title: ${quoted(tr('Untitled presentation'))}, text: '' }]`,
    }),
  },
  {
    id: 'list',
    icon: 'briefcase',
    name: tr('Client tracking'),
    about: tr('A list in columns, a form, and a block on each client’s page.'),
    files: list(tr),
  },
  {
    id: 'trade',
    icon: 'binoculars',
    name: tr('A trade'),
    about: tr(
      'A kind of client to look for, what you note about them and where to find them. Adapt it to yours.',
    ),
    files: trade(tr),
  },
  {
    id: 'blank',
    icon: 'plus',
    name: tr('Empty page'),
    about: tr('Nothing written: start from code or from a request.'),
    files: blank(tr),
  },
];
/** Shown to the AI */
export const exampleFiles = (): AppFiles => list((text) => text);
