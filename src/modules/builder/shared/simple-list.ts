/**
 * Une liste à remplir, faite avec un petit formulaire : le vrai module qui en sort lit ses champs dans `fields.json`, donc en
 * ajouter un plus tard ne demande pas de toucher aux pages.
 */
import type { AppFiles } from './app.js';

export const FIELD_TYPES = [
  'text',
  'long_text',
  'number',
  'amount',
  'date',
  'boolean',
  'choice',
  'link',
  'email',
  'phone',
  'client',
  'person',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export interface ListField {
  label: string;
  type: FieldType;
  /** Pour un choix */
  options?: string[];
}

type Say = (text: string) => string;
const json = (value: object) => `${JSON.stringify(value, null, 2)}\n`;
/** Dans un attribut entre guillemets doubles, ou dans du JavaScript */
const text = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** « Date de visite » → dateDeVisite ; deux champs du même nom ne se mélangent pas */
export function fieldKeys(labels: readonly string[]): string[] {
  const taken = new Set(['id', 'clientId', 'clientName', 'createdAt', 'updatedAt', 'createdBy']);
  return labels.map((label) => {
    const words = label
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? ['champ'];
    const base = words
      .map((word, at) => (at ? word[0]!.toUpperCase() + word.slice(1) : word))
      .join('')
      .replace(/^\d/, 'n$&')
      .slice(0, 40);
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base}${n}`;
    taken.add(key);
    return key;
  });
}

const aboutOf = (fields: readonly ListField[], keys: readonly string[]) =>
  `data = { ${fields
    .map(({ label, type }, at) =>
      type === 'client'
        ? 'clientId, clientName'
        : `${keys[at]}${type === 'amount' ? ' (en centimes)' : ''} : ${label}`,
    )
    .join(', ')} }`;

/** Ce que l'assistant remplit quand on lui dicte une ligne ; seule la première valeur est obligatoire */
const inputOf = ({ label, type, options }: ListField, key: string, at: number) => [
  type === 'client' ? 'clientId' : key,
  {
    label,
    ...(type === 'amount'
      ? { format: 'money' }
      : type === 'date' || type === 'client'
        ? { format: type }
        : {}),
    ...(options ? { choices: Object.fromEntries(options.map((option) => [option, option])) } : {}),
    ...(at ? { optional: true } : {}),
  },
];

export function simpleList(tr: Say, name: string, fields: readonly ListField[]): AppFiles {
  const keys = fieldKeys(fields.map(({ label }) => label));
  const has = (type: FieldType) => fields.some((field) => field.type === type);
  const permissions = [
    ...(has('client') ? ['clients:read'] : []),
    ...(has('person') ? ['team:read'] : []),
    ...(has('link') ? ['web'] : []),
  ];
  return {
    'module.json': json({
      name,
      description: '',
      icon: 'list',
      category: 'follow',
      pages: [{ path: '', label: name, file: 'Main.vue' }],
      ...(has('client') ? { client: { label: name, file: 'Client.vue' } } : {}),
      collections: { entries: { about: aboutOf(fields, keys).slice(0, 600) } },
      assistant: [
        {
          action: 'add',
          label: tr('Ajouter à « {name} »').replace('{name}', name).slice(0, 60),
          input: Object.fromEntries(fields.map((field, at) => inputOf(field, keys[at]!, at))),
        },
      ],
      permissions,
    }),
    'fields.json': json(fields.map((field, at) => ({ key: keys[at], ...field }))),
    'server.js': server(tr),
    'EntryDialog.vue': entryDialog(tr),
    'Main.vue': main(tr),
    ...(has('client') ? { 'Client.vue': client(tr) } : {}),
  };
}

const server = (tr: Say) => `import { action, core } from 'decroche';
import fields from './fields.json';

/** ${tr('Une ligne dictée à l’assistant ; ce qu’elle contient est dit dans module.json')} */
action('add', async (input) => {
  const data = { clientId: input.clientId ?? null, clientName: '' };
  for (const { key, type } of fields) if (type !== 'client') data[key] = input[key] ?? null;
  if (data.clientId) data.clientName = (await core.clients.get({ id: data.clientId }))?.name ?? '';
  return core.data.create({ collection: 'entries', data });
});
`;

const entryDialog = (tr: Say) => `<script setup>
import { reactive } from 'vue';
import { cents, Checkbox, core, Dialog, Field, Select, useAsync } from 'decroche';
import fields from './fields.json';

/** entry : ${tr('celle qu’on modifie, ou rien pour en ajouter une')} */
const props = defineProps({ entry: Object, client: Object });
const emit = defineEmits(['saved', 'close']);
const form = reactive({
  clientId: props.entry?.clientId ?? props.client?.id ?? null,
  clientName: props.entry?.clientName ?? props.client?.name ?? '',
});
for (const { key, type } of fields) {
  const value = props.entry?.[key] ?? null;
  form[key] = type === 'amount' && value !== null ? String(value / 100).replace('.', ',') : value;
}
const { data: team } = useAsync(
  () => (fields.some(({ type }) => type === 'person') ? core.team.list() : []),
  [],
);
const INPUTS = { number: 'number', date: 'date', email: 'email', phone: 'tel' };

async function pick() {
  const picked = await core.ui.pickClient();
  if (picked) Object.assign(form, { clientId: picked.id, clientName: picked.name });
}
async function save() {
  const data = { clientId: form.clientId, clientName: form.clientName };
  for (const { key, label, type } of fields) {
    const value = typeof form[key] === 'string' ? form[key].trim() : form[key];
    data[key] = value === '' ? null : value;
    if (type !== 'amount' || data[key] === null) continue;
    data[key] = cents(value);
    if (data[key] === null) throw new Error(\`\${label} : ${tr('écris un montant, comme 12,50.')}\`);
  }
  if (props.entry) await core.data.update({ collection: 'entries', id: props.entry.id, data });
  else await core.data.create({ collection: 'entries', data });
  emit('saved');
}
</script>

<template>
  <Dialog
    :title="entry ? ${text(tr('Modifier'))} : ${text(tr('Ajouter'))}"
    :submit-label="${text(tr('Enregistrer'))}"
    :submit="save"
    :disabled="!form[fields[0].key] && !form.clientId"
    @close="emit('close')"
  >
    <template v-for="{ key, label, type, options } in fields" :key="key">
      <Checkbox v-if="type === 'boolean'" v-model="form[key]" :label="label" />
      <Field v-else-if="type !== 'client' || !client" :label="label">
        <button v-if="type === 'client'" type="button" class="btn" @click="pick">{{ form.clientName || ${text(tr('Choisir'))} }}</button>
        <textarea v-else-if="type === 'long_text'" v-model="form[key]" rows="4"></textarea>
        <Select v-else-if="type === 'choice'" v-model="form[key]" :options="options.map((value) => ({ value, label: value }))" />
        <Select v-else-if="type === 'person'" v-model="form[key]" :options="team.map(({ name }) => ({ value: name, label: name }))" />
        <input v-else v-model="form[key]" :type="INPUTS[type] ?? 'text'" :inputmode="type === 'amount' ? 'decimal' : undefined" step="any" />
      </Field>
    </template>
  </Dialog>
</template>
`;

const main = (tr: Say) => `<script setup>
import { computed, ref } from 'vue';
import { Board, ClientLink, core, DataTable, date, Empty, Icon, Link, Menu, money, Page, Segmented, today, useAsync } from 'decroche';
import EntryDialog from './EntryDialog.vue';
import fields from './fields.json';
import { name } from './module.json';

const { data: entries, error, loading, reload } = useAsync(() => core.data.list({ collection: 'entries', desc: true, limit: 5000 }), []);
const editing = ref(null);

const FORMATS = { amount: 'money', number: 'number', date: 'date', boolean: 'boolean' };
const columns = fields
  .filter(({ type }) => type !== 'long_text')
  .map(({ key, label, type }) => ({ key: type === 'client' ? 'clientName' : key, label, format: FORMATS[type] }));
const links = fields.filter(({ type }) => type === 'link');

/** ${tr('Le premier choix range aussi la liste en colonnes')} */
const step = fields.find(({ type }) => type === 'choice');
const view = ref('table');
const steps = computed(() => [
  ...(entries.value.some((entry) => !entry[step.key]) ? [{ key: '', label: ${text(tr('Pas encore dit'))} }] : []),
  ...step.options.map((value) => ({ key: value, label: value })),
]);
const cards = computed(() => entries.value.map((entry) => ({ ...entry, [step.key]: entry[step.key] ?? '' })));
const details = (entry) =>
  fields
    .filter(({ key, type }) => entry[key] && ['amount', 'date', 'person'].includes(type))
    .map(({ key, type }) => (type === 'amount' ? money(entry[key]) : type === 'date' ? date(entry[key]) : entry[key]))
    .join(', ');
async function move(entry, value) {
  await core.data.update({ collection: 'entries', id: entry.id, data: { [step.key]: value || null } });
  await reload();
}

async function saved() {
  editing.value = null;
  await reload();
}
async function remove(entry) {
  const yes = await core.ui.confirm({ title: ${text(tr('Supprimer cette ligne ?'))}, yes: ${text(tr('Supprimer'))}, danger: true });
  if (!yes) return;
  await core.data.remove({ collection: 'entries', id: entry.id });
  await reload();
}
/** ${tr('S’ouvre dans Excel')} */
function save() {
  const cell = (value) => {
    const written = String(value ?? '');
    // ${tr('Un tableur lirait ces débuts comme une formule')}
    return \`"\${(/^[=+@-]/.test(written) ? "'" + written : written).replaceAll('"', '""')}"\`;
  };
  const values = (entry) =>
    fields.map(({ key, type }) => {
      const value = type === 'client' ? entry.clientName : entry[key];
      return type === 'amount' && value !== null ? String(value / 100).replace('.', ',') : value;
    });
  const lines = [fields.map(({ label }) => label), ...entries.value.map(values)];
  return core.ui.download({
    name: \`\${name} \${today()}.csv\`,
    content: '\\uFEFF' + lines.map((line) => line.map(cell).join(';')).join('\\r\\n'),
    type: 'text/csv',
  });
}
</script>

<template>
  <Page :title="name">
    <template v-if="entries.length" #actions>
      <Segmented
        v-if="step"
        v-model="view"
        :label="${text(tr('Affichage'))}"
        :options="[
          { value: 'table', label: ${text(tr('Tableau'))} },
          { value: 'board', label: ${text(tr('Colonnes'))} },
        ]"
      />
      <button type="button" class="btn" @click="save"><Icon name="download" :size="17" />${tr('Exporter')}</button>
      <button type="button" class="btn primary" @click="editing = {}"><Icon name="plus" :size="17" />${tr('Ajouter')}</button>
    </template>

    <p v-if="error" class="notice danger">{{ error }}</p>
    <Empty v-else-if="!loading && !entries.length" :title="${text(tr('Rien pour l’instant'))}">
      <button type="button" class="btn primary" @click="editing = {}"><Icon name="plus" :size="17" />${tr('Ajouter')}</button>
    </Empty>
    <Board v-else-if="view === 'board'" :items="cards" :columns="steps" :by="step.key" @move="move">
      <template #default="{ item }">
        <button type="button" class="link" @click="editing = item">{{ item[fields[0].key] || item.clientName }}</button>
        <ClientLink v-if="item.clientId" :id="item.clientId" :name="item.clientName" />
        <small class="muted">{{ details(item) }}</small>
      </template>
    </Board>
    <DataTable v-else-if="entries.length" :rows="entries" :columns="columns" searchable @open="editing = $event">
      <template #clientName="{ row }">
        <ClientLink v-if="row.clientId" :id="row.clientId" :name="row.clientName" />
      </template>
      <template v-for="{ key } in links" :key="key" #[key]="{ value }">
        <Link v-if="value" :to="/^https?:/.test(value) ? value : \`https://\${value}\`">{{ value }}</Link>
      </template>
      <template #actions="{ row }">
        <Menu
          :items="[{ key: 'remove', label: ${text(tr('Supprimer'))}, icon: 'trash', danger: true }]"
          icon="more"
          button-class="btn ghost icon"
          :aria-label="${text(tr('Actions'))}"
          @select="remove(row)"
        />
      </template>
    </DataTable>

    <EntryDialog v-if="editing" :entry="editing.id ? editing : undefined" @saved="saved" @close="editing = null" />
  </Page>
</template>
`;

const client = (tr: Say) => `<script setup>
import { ref } from 'vue';
import { core, Icon, useAsync, useClient } from 'decroche';
import EntryDialog from './EntryDialog.vue';
import fields from './fields.json';

const client = useClient();
const editing = ref(null);
const { data: entries, reload } = useAsync(() => core.data.list({ collection: 'entries', clientId: client.value.id }), []);
/** ${tr('Ce qui la nomme, puis où elle en est')} */
const title = fields.find(({ type }) => type !== 'client') ?? fields[0];
const step = fields.find(({ type }) => type === 'choice');
async function saved() {
  editing.value = null;
  await reload();
}
</script>

<template>
  <ul v-if="entries.length" class="cells">
    <li v-for="entry in entries" :key="entry.id" class="cell">
      <button type="button" class="link" @click="editing = entry">{{ entry[title.key] || ${text(tr('Ouvrir'))} }}</button>
      <span v-if="step && step !== title" class="muted">{{ entry[step.key] }}</span>
    </li>
  </ul>
  <button type="button" class="btn sm" @click="editing = {}"><Icon name="plus" :size="16" />${tr('Ajouter')}</button>
  <EntryDialog v-if="editing" :entry="editing.id ? editing : undefined" :client="client" @saved="saved" @close="editing = null" />
</template>
`;
