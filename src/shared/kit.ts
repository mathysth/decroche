/**
 * What a module imports from “decroche”. The same list serves the compiler (a missing name is refused with its line),
 * the editor and the AI. `ui/frame/kit.ts` provides each name; TypeScript there refuses an omission.
 */
export interface KitEntry {
  name: string;
  /** Written the way you use it */
  use: string;
  about: string;
}

export const KIT_COMPONENTS = [
  {
    name: 'Page',
    use: '<Page title="…" text="…" back="page"> <template #actions>buttons</template> content </Page>',
    about:
      'The frame of a page: title, one sentence (text, or a #text slot), buttons on the right, then the content. One per view. `v-model:title`: the title is edited in place. `back`: the module page to go back to.',
  },
  {
    name: 'Split',
    use: '<Split label="Messages" :open="!!opened" title="…" back=""> <template #side> the list </template> <template #actions/> the content </Split>',
    about:
      'A list on the left, content on the right, instead of Page. On a phone, one then the other: `open` says the content is open, `back` the module page to go back to. Without `title`, the content has no header. The list scrolls in class="scroll".',
  },
  {
    name: 'Grid',
    use: '<Grid :columns="3" :min="260"> … </Grid>',
    about:
      'A grid that wraps by itself. `columns`: columns at most; `min`: minimum width in pixels. A child takes two columns with class="wide", the whole row with class="full".',
  },
  {
    name: 'Card',
    use: '<Card title="…" text="…"> <template #actions/> content </Card>',
    about: 'A framed block. Never a block inside a block.',
  },
  {
    name: 'Stat',
    use: '<Stat label="Sold this month" :value="money(cents)" hint="…" :delta="12" />',
    about:
      'A figure to remember. `delta`: change in %, with its colour; `down-is-good` reverses it.',
  },
  {
    name: 'DataTable',
    use: `<DataTable :rows="rows" :columns="[{ key: 'name', label: 'Name' }, { key: 'total', label: 'Total', format: 'money' }]" searchable :sort="{ key: 'total', desc: true }" @open="(row) => …"> <template #name="{ row, value }">…</template> <template #actions="{ row }">…</template> </DataTable>`,
    about:
      'A sorted, searchable and paginated table. `format`: text, number, money (cents), percent, date, datetime, boolean, or a function (value, row) => text. A slot named after a column replaces its cell. `empty`: sentence shown when there is nothing. `page-size` (50). `selected` (v-model): array of ids, adds checkboxes.',
  },
  {
    name: 'Chart',
    use: `<Chart type="bar" :rows="rows" x="month" :series="[{ key: 'sold', label: 'Sold' }]" format="money" :height="280" />`,
    about:
      'A chart. `type`: bar, line, area, pie, donut. `rows`: objects; `x`: key of the labels; `series`: keys of the values (only one for pie and donut, one colour per row). `stacked`, `horizontal` for bar. `format` as in DataTable. `target`: { value, label }, a reference line. Tooltip, legend and table of values included.',
  },
  {
    name: 'Sheet',
    use: '<Sheet v-model="sheet" :rows="40" :columns="12" />',
    about: `A spreadsheet like Excel: typing, selection, copy and paste with Excel, formulas (=SUM(A1:A9), AVERAGE, MIN, MAX, COUNT, IF, ROUND, + - * / ^ & comparisons). Value: { cells: { A1: { v: 'text, number or =formula', bold?, format?: 'number' | 'money' | 'percent' | 'date' } }, widths?: { A: 160 } }. \`readonly\`. To be saved with core.data.`,
  },
  {
    name: 'Slides',
    use: '<Slides v-model="slides" />',
    about: `A presentation like PowerPoint: list, layout, text editable on the slide, full screen, PDF. Value: array of { id, layout, title?, text?, bullets?: string[], left?: string[], right?: string[], value?, chart?: { type, rows, x, series, format }, notes? }. layout: title, bullets, columns, chart, number, quote. \`readonly\`.`,
  },
  {
    name: 'Board',
    use: `<Board :items="items" :columns="[{ key: 'todo', label: 'To do' }]" by="step" @move="(item, key) => …"> <template #default="{ item }">…</template> </Board>`,
    about:
      'A board in columns: cards are dragged from one column to another. `by`: the object key that says its column.',
  },
  {
    name: 'ClientLink',
    use: '<ClientLink :id="row.clientId" :name="row.clientName" />',
    about: 'A client’s name, which opens their page.',
  },
  {
    name: 'Link',
    use: '<Link to="detail/12">Open</Link>, <Link to="https://example.com">their website</Link>',
    about:
      'A link to a page of the module, a page of Décroche (“/clients/12”), or a website in a new tab (“web” permission).',
  },
  {
    name: 'Status',
    use: '<Status :client="client" />',
    about: 'The stage of a client returned by core.clients: its colour dot and its name.',
  },
  {
    name: 'Face',
    use: '<Face :name="client.name" :size="42" />',
    about: 'A circle with the initial of a name.',
  },
  {
    name: 'Html',
    use: '<Html :html="mail.html" title="Their message" :images="images" @remote="(urls) => …" />',
    about:
      'HTML written by someone else, such as an email: cleaned, isolated, at its own height. Nothing runs in it, nothing comes from the web. `remote` gives the addresses of the missing images; `images`: { address: "data:…" }, what core.mail.images returns. With the “web” permission, its links open.',
  },
  {
    name: 'EditableText',
    use: '<EditableText title="Notes" placeholder="…" :value="text" @save="(text) => …" />',
    about:
      'A long text under its title, formatted (**bold**, lists): it reads like a page, is edited by clicking into it and is saved on leaving. `level`: 2 or 3.',
  },
  {
    name: 'RichText',
    use: '<RichText :value="text" />',
    about: 'The same formatted text, read only.',
  },
  {
    name: 'Paper',
    use: '<Paper ref="paper" title="Alma contract"> the document </Paper>, then paper.value.print()',
    about:
      'A document in A4 pages: it reads on screen, and `print()` prints only it, or saves it as a PDF. `title`: the file name. class="keep" on what must not be split between two pages.',
  },
  {
    name: 'Company',
    use: '<Company v-model="company" :name="row.name" :website="row.website" />',
    about:
      'The company behind a name: legal form, headcount, revenue, read from the French company register. The value is the object returned by core.companies.get, to be saved. “web” permission.',
  },
  {
    name: 'Chip',
    use: '<Chip :name="tag" @remove="…">{{ tag }}</Chip>',
    about: 'A tag that can be removed.',
  },
  {
    name: 'Fold',
    use: '<Fold title="Day by day" hint="…"> content </Fold>',
    about: 'A title that opens in place: the detail that can wait one more click.',
  },
  {
    name: 'Dialog',
    use: '<Dialog v-if="open" title="…" submit-label="Save" :submit="save" @close="open = false"> fields </Dialog>',
    about:
      'A window with a form. `submit` is an async function: an error is shown inside and the window stays open; close it yourself when it’s done. `disabled`, `danger`, `hint`.',
  },
  {
    name: 'Field',
    use: '<Field label="Name" hint="…"> <input v-model="name" /> </Field>',
    about:
      'A field and its label. input, textarea and select are already styled. class="fields" around several fields lays them out in a grid.',
  },
  {
    name: 'Select',
    use: `<Select v-model="value" :options="[{ value: 'a', label: 'A' }]" placeholder="…" />`,
    about: 'A drop-down list, searchable if it is long.',
  },
  {
    name: 'Segmented',
    use: `<Segmented v-model="view" label="Display" :options="[{ value: 'week', label: 'Week' }]" />`,
    about: 'Two to five choices side by side: a period, a view.',
  },
  { name: 'Switch', use: '<Switch v-model="on" label="…" />', about: 'Yes or no, right away.' },
  { name: 'Checkbox', use: '<Checkbox v-model="done" label="…" />', about: 'A checkbox.' },
  {
    name: 'Menu',
    use: `<Menu :items="[{ key: 'edit', label: 'Edit', icon: 'edit' }]" icon="more" aria-label="…" button-class="btn ghost icon" @select="(key) => …" />`,
    about: 'A menu of actions. `danger: true` on what deletes.',
  },
  {
    name: 'FileThumb',
    use: '<FileThumb :file="file" class="thumb" />',
    about:
      'The thumbnail of a core.files file: the first page of a PDF, the image, the top of a spreadsheet; otherwise an icon. Give it a height.',
  },
  {
    name: 'Icon',
    use: '<Icon name="plus" :size="17" />',
    about: 'An icon of the app.',
  },
  {
    name: 'Empty',
    use: '<Empty title="Nothing yet" text="…"> button </Empty>',
    about: 'An empty screen, with what to do.',
  },
  { name: 'Spinner', use: '<Spinner />', about: 'Work in progress.' },
] as const satisfies readonly KitEntry[];

export const KIT_FUNCTIONS = [
  {
    name: 'core',
    use: 'await core.clients.list({ search })',
    about:
      'The whole app, through its methods (see below). Always async. An error is an Error with a readable message.',
  },
  {
    name: 'on',
    use: "on('lead.created', ({ clientId, data }) => reload())",
    about:
      'Listens to an event while the view is open. The module’s own events are listened to with their full name, “<module>.<name>”.',
  },
  {
    name: 'useAsync',
    use: 'const { data, error, loading, reload } = useAsync(() => core.clients.list(), [])',
    about:
      'Reads data when the view opens. `data` starts with the second value. `reload()` reads again without clearing.',
  },
  {
    name: 'useClient',
    use: 'const client = useClient()',
    about: 'In the `client` view: ref of { id, name }, the client on screen. Null elsewhere.',
  },
  {
    name: 'useFound',
    use: 'const found = useFound()',
    about:
      'In the `found` view: ref of { id, clientId }, the company found on screen; clientId stays null until it is kept.',
  },
  {
    name: 'useSale',
    use: 'const sale = useSale()',
    about:
      'In the `sale` view: ref of { id, clientId, clientName }, the sale on screen. Get the rest with core.sales.get.',
  },
  {
    name: 'useUnsaved',
    use: 'useUnsaved(() => JSON.stringify(form) !== saved.value)',
    about: 'True: leaving the page asks first if what is written would be lost.',
  },
  {
    name: 'kept',
    use: "const draft = kept('draft', { subject: '', body: '' })",
    about:
      'ref kept in the person’s browser, from one visit to the next: a draft, a display choice. The second argument is its starting value. What really matters goes in core.data.',
  },
  {
    name: 'usePlace',
    use: 'const place = usePlace()',
    about:
      'ref of { page, rest, query }: after ui.go("detail/12"), page is "detail" and rest ["12"].',
  },
  {
    name: 'useSettings',
    use: 'const settings = useSettings()',
    about: 'ref of the settings declared in module.json.',
  },
  {
    name: 't',
    use: "t('{count:call|calls} logged', { count })",
    about:
      'The text in the person’s language. The translation is in locales/en.json (or fr.json): { "text written here": "its translation" }; without it, the text stays as is. {name} inserts a value, {count:one|many} the right word for the number. The names in module.json are translated there too.',
  },
  { name: 'money', use: 'money(12990) → “€129.90”', about: 'Cents as euros.' },
  {
    name: 'cents',
    use: "cents('12,50') → 1250",
    about: 'An amount typed in a field, in cents; null if it isn’t one.',
  },
  {
    name: 'number',
    use: 'number(1234.5, 1)',
    about: 'A readable number, with that many decimals.',
  },
  { name: 'percent', use: 'percent(12.5) → “12.5%”', about: 'A percentage.' },
  {
    name: 'date',
    use: "date('2026-03-01', 'weekday')",
    about:
      'A readable date. Style: short (2 Dec 2026, the default), long (2 December 2026), weekday (Wednesday 2 December), weekdayShort (Wed 2 Dec), dayMonth (2 Dec), monthYear.',
  },
  {
    name: 'ago',
    use: 'ago(iso) → “3 days ago”',
    about: 'How long ago, or how long from now.',
  },
  {
    name: 'moment',
    use: 'moment(iso) → “yesterday at 14:30”',
    about: 'A moment inside a sentence: today, yesterday, tomorrow, or the day, and the time.',
  },
  { name: 'fileSize', use: 'fileSize(file.size) → “1.2 MB”', about: 'The size of a file.' },
  { name: 'dateTime', use: 'dateTime(iso)', about: 'A date and its time.' },
  {
    name: 'month',
    use: "month('2026-03') → “March 2026”",
    about: 'A readable month; “Dec” with month(value, "short").',
  },
  { name: 'today', use: 'today() → “2026-03-01”', about: 'Today’s date, YYYY-MM-DD.' },
  { name: 'locale', use: "locale === 'fr'", about: 'The person’s language: “fr” or “en”.' },
] as const satisfies readonly KitEntry[];

export type KitName =
  (typeof KIT_COMPONENTS)[number]['name'] | (typeof KIT_FUNCTIONS)[number]['name'];
export const KIT_NAMES: readonly KitName[] = [
  ...KIT_COMPONENTS.map(({ name }) => name),
  ...KIT_FUNCTIONS.map(({ name }) => name),
];

/** In `server.js`: no screen, so the core and what responds */
export const SERVER_FUNCTIONS = [
  {
    name: 'core',
    use: 'await core.data.list({ collection })',
    about: 'The same core as in a page, without core.ui.',
  },
  {
    name: 'on',
    use: "on('sale.changed', async ({ clientId, data }) => { … })",
    about: 'Reacts to an event, even when nobody has the module open.',
  },
  {
    name: 'action',
    use: "action('import', async (input) => { … return { count } })",
    about: 'What your pages request with core.server.run({ name, input }).',
  },
  {
    name: 'service',
    use: "service('total', async (input) => { … })",
    about:
      'What other modules request with core.modules.ask({ service: "<module>.total", input }).',
  },
  {
    name: 'task',
    use: "task('resume', 'day', async () => { … })",
    about: 'A recurring task: “hour” or “day”.',
  },
] as const satisfies readonly KitEntry[];
export const SERVER_NAMES = SERVER_FUNCTIONS.map(({ name }) => name);

/** Icons of the app, for `icon` and <Icon>. The interface checks that they exist. */
export const ICONS = [
  'search',
  'phone',
  'mail',
  'globe',
  'external',
  'x',
  'check',
  'help',
  'list',
  'columns',
  'plus',
  'sliders',
  'tag',
  'trash',
  'copy',
  'refresh',
  'play',
  'stop',
  'file',
  'folder',
  'grid',
  'clock',
  'alert',
  'info',
  'filter',
  'calendar',
  'pin',
  'binoculars',
  'edit',
  'link',
  'more',
  'undo',
  'home',
  'eyeOff',
  'chevronDown',
  'message',
  'euro',
  'board',
  'table',
  'image',
  'bookmark',
  'paperclip',
  'eye',
  'note',
  'sort',
  'user',
  'users',
  'target',
  'heart',
  'chart',
  'briefcase',
  'star',
  'flag',
  'megaphone',
  'receipt',
  'package',
  'signature',
  'wallet',
  'lifebuoy',
  'book',
  'gift',
  'route',
  'upload',
  'download',
] as const;
