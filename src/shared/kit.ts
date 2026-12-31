/**
 * Ce qu'un module importe de « decroche ». La même liste sert au compilateur (un nom absent est refusé avec sa ligne), à
 * l'éditeur et à l'IA. `ui/frame/kit.ts` donne chaque nom ; TypeScript y refuse un oubli.
 */
export interface KitEntry {
  name: string;
  /** Écrit comme on s'en sert */
  use: string;
  about: string;
}

export const KIT_COMPONENTS = [
  {
    name: 'Page',
    use: '<Page title="…" text="…" back="page"> <template #actions>boutons</template> contenu </Page>',
    about:
      'Le cadre d’une page : titre, une phrase (text, ou un slot #text), boutons à droite, puis le contenu. Une par vue. `v-model:title` : le titre se corrige sur place. `back` : page du module où revenir.',
  },
  {
    name: 'Split',
    use: '<Split label="Messages" :open="!!opened" title="…" back=""> <template #side> la liste </template> <template #actions/> le contenu </Split>',
    about:
      'Une liste à gauche, un contenu à droite, à la place de Page. Sur téléphone, l’une puis l’autre : `open` dit que le contenu est ouvert, `back` la page du module où revenir. Sans `title`, le contenu n’a pas d’en-tête. La liste défile dans class="scroll".',
  },
  {
    name: 'Grid',
    use: '<Grid :columns="3" :min="260"> … </Grid>',
    about:
      'Une grille qui passe à la ligne toute seule. `columns` : colonnes au plus ; `min` : largeur minimale en pixels. Un enfant prend deux colonnes avec class="wide", toute la ligne avec class="full".',
  },
  {
    name: 'Card',
    use: '<Card title="…" text="…"> <template #actions/> contenu </Card>',
    about: 'Un bloc encadré. Jamais un bloc dans un bloc.',
  },
  {
    name: 'Stat',
    use: '<Stat label="Vendu ce mois-ci" :value="money(cents)" hint="…" :delta="12" />',
    about:
      'Un chiffre à retenir. `delta` : évolution en %, avec sa couleur ; `down-is-good` l’inverse.',
  },
  {
    name: 'DataTable',
    use: `<DataTable :rows="rows" :columns="[{ key: 'name', label: 'Nom' }, { key: 'total', label: 'Total', format: 'money' }]" searchable :sort="{ key: 'total', desc: true }" @open="(row) => …"> <template #name="{ row, value }">…</template> <template #actions="{ row }">…</template> </DataTable>`,
    about:
      'Un tableau trié, cherché et paginé. `format` : text, number, money (centimes), percent, date, datetime, boolean, ou une fonction (valeur, ligne) => texte. Un slot au nom d’une colonne remplace sa cellule. `empty` : phrase quand il n’y a rien. `page-size` (50). `selected` (v-model) : tableau d’id, ajoute des cases à cocher.',
  },
  {
    name: 'Chart',
    use: `<Chart type="bar" :rows="rows" x="month" :series="[{ key: 'sold', label: 'Vendu' }]" format="money" :height="280" />`,
    about:
      'Un graphique. `type` : bar, line, area, pie, donut. `rows` : objets ; `x` : clé des libellés ; `series` : clés des valeurs (une seule pour pie et donut, une couleur par ligne). `stacked`, `horizontal` pour bar. `format` comme DataTable. `target` : { value, label }, une ligne de repère. Infobulle, légende et tableau des valeurs compris.',
  },
  {
    name: 'Sheet',
    use: '<Sheet v-model="sheet" :rows="40" :columns="12" />',
    about: `Un tableur comme Excel : saisie, sélection, copier-coller avec Excel, formules (=SOMME(A1:A9), =SUM, MOYENNE, MIN, MAX, NB, SI, ARRONDI, + - * / ^ & comparaisons). Valeur : { cells: { A1: { v: 'texte, nombre ou =formule', bold?, format?: 'number' | 'money' | 'percent' | 'date' } }, widths?: { A: 160 } }. \`readonly\`. À enregistrer avec core.data.`,
  },
  {
    name: 'Slides',
    use: '<Slides v-model="slides" />',
    about: `Une présentation comme PowerPoint : liste, mise en page, texte modifiable sur la diapo, plein écran, PDF. Valeur : tableau de { id, layout, title?, text?, bullets?: string[], left?: string[], right?: string[], value?, chart?: { type, rows, x, series, format }, notes? }. layout : title, bullets, columns, chart, number, quote. \`readonly\`.`,
  },
  {
    name: 'Board',
    use: `<Board :items="items" :columns="[{ key: 'todo', label: 'À faire' }]" by="step" @move="(item, key) => …"> <template #default="{ item }">…</template> </Board>`,
    about:
      'Un tableau en colonnes : les cartes se glissent d’une colonne à l’autre. `by` : clé de l’objet qui dit sa colonne.',
  },
  {
    name: 'ClientLink',
    use: '<ClientLink :id="row.clientId" :name="row.clientName" />',
    about: 'Le nom d’un client, qui ouvre sa page.',
  },
  {
    name: 'Link',
    use: '<Link to="detail/12">Voir</Link>, <Link to="https://exemple.com">son site</Link>',
    about:
      'Un lien vers une page du module, une page de Décroche (« /clients/12 »), ou un site dans un nouvel onglet (permission « web »).',
  },
  {
    name: 'Status',
    use: '<Status :client="client" />',
    about: 'L’étape d’un client rendu par core.clients : son point de couleur et son nom.',
  },
  {
    name: 'Face',
    use: '<Face :name="client.name" :size="42" />',
    about: 'Un rond avec l’initiale d’un nom.',
  },
  {
    name: 'Html',
    use: '<Html :html="mail.html" title="Son message" :images="images" @remote="(urls) => …" />',
    about:
      'Du HTML écrit par quelqu’un d’autre, un e-mail : nettoyé, isolé, à sa hauteur. Rien ne s’y exécute, rien ne vient du web. `remote` donne les adresses des images qui manquent ; `images` : { adresse: "data:…" }, ce que rend core.mail.images. Avec la permission « web », ses liens s’ouvrent.',
  },
  {
    name: 'EditableText',
    use: '<EditableText title="Notes" placeholder="…" :value="text" @save="(text) => …" />',
    about:
      'Un long texte sous son titre, mis en forme (**gras**, listes) : il se lit comme une page, se corrige en cliquant dedans et s’enregistre en sortant. `level` : 2 ou 3.',
  },
  {
    name: 'RichText',
    use: '<RichText :value="text" />',
    about: 'Le même texte mis en forme, à lire seulement.',
  },
  {
    name: 'Paper',
    use: '<Paper ref="paper" title="Contrat Alma"> le document </Paper>, puis paper.value.print()',
    about:
      'Un document en pages A4 : il se lit à l’écran, et `print()` n’imprime que lui, ou l’enregistre en PDF. `title` : le nom du fichier. class="keep" sur ce qui ne se coupe pas entre deux pages.',
  },
  {
    name: 'Company',
    use: '<Company v-model="company" :name="row.name" :website="row.website" />',
    about:
      'L’entreprise derrière un nom : forme, effectif, chiffre d’affaires, lus au registre français. La valeur est l’objet rendu par core.companies.get, à enregistrer. Permission « web ».',
  },
  {
    name: 'Chip',
    use: '<Chip :name="tag" @remove="…">{{ tag }}</Chip>',
    about: 'Une pastille qu’on peut retirer.',
  },
  {
    name: 'Fold',
    use: '<Fold title="Jour par jour" hint="…"> contenu </Fold>',
    about: 'Un titre qui s’ouvre sur place : le détail qui peut attendre un clic de plus.',
  },
  {
    name: 'Dialog',
    use: '<Dialog v-if="open" title="…" submit-label="Enregistrer" :submit="save" @close="open = false"> champs </Dialog>',
    about:
      'Une fenêtre avec un formulaire. `submit` est une fonction async : une erreur s’affiche dedans et la fenêtre reste ouverte ; ferme-la toi-même quand c’est fait. `disabled`, `danger`, `hint`.',
  },
  {
    name: 'Field',
    use: '<Field label="Nom" hint="…"> <input v-model="name" /> </Field>',
    about:
      'Un champ et son libellé. input, textarea et select sont déjà habillés. class="fields" autour de plusieurs champs les met en grille.',
  },
  {
    name: 'Select',
    use: `<Select v-model="value" :options="[{ value: 'a', label: 'A' }]" placeholder="…" />`,
    about: 'Une liste déroulante, cherchable si elle est longue.',
  },
  {
    name: 'Segmented',
    use: `<Segmented v-model="view" label="Affichage" :options="[{ value: 'week', label: 'Semaine' }]" />`,
    about: 'Deux à cinq choix côte à côte : une période, une vue.',
  },
  { name: 'Switch', use: '<Switch v-model="on" label="…" />', about: 'Oui ou non, tout de suite.' },
  { name: 'Checkbox', use: '<Checkbox v-model="done" label="…" />', about: 'Une case à cocher.' },
  {
    name: 'Menu',
    use: `<Menu :items="[{ key: 'edit', label: 'Modifier', icon: 'edit' }]" icon="more" aria-label="…" button-class="btn ghost icon" @select="(key) => …" />`,
    about: 'Un menu d’actions. `danger: true` sur ce qui supprime.',
  },
  {
    name: 'FileThumb',
    use: '<FileThumb :file="file" class="thumb" />',
    about:
      'La vignette d’un fichier de core.files : la première page d’un PDF, l’image, le haut d’un tableau ; une icône sinon. Donne-lui une hauteur.',
  },
  {
    name: 'Icon',
    use: '<Icon name="plus" :size="17" />',
    about: 'Une icône de l’application.',
  },
  {
    name: 'Empty',
    use: '<Empty title="Rien pour l’instant" text="…"> bouton </Empty>',
    about: 'Un écran vide, avec ce qu’il faut faire.',
  },
  { name: 'Spinner', use: '<Spinner />', about: 'Un travail en cours.' },
] as const satisfies readonly KitEntry[];

export const KIT_FUNCTIONS = [
  {
    name: 'core',
    use: 'await core.clients.list({ search })',
    about:
      'Toute l’application, par ses méthodes (voir plus bas). Toujours async. Une erreur est une Error au message lisible.',
  },
  {
    name: 'on',
    use: "on('lead.created', ({ clientId, data }) => reload())",
    about:
      'Écoute un événement pendant que la vue est ouverte. Les siens s’écoutent avec leur nom complet, « <module>.<nom> ».',
  },
  {
    name: 'useAsync',
    use: 'const { data, error, loading, reload } = useAsync(() => core.clients.list(), [])',
    about:
      'Lit une donnée en ouvrant la vue. `data` commence avec la deuxième valeur. `reload()` relit sans effacer.',
  },
  {
    name: 'useClient',
    use: 'const client = useClient()',
    about: 'Dans la vue `client` : ref de { id, name }, le client à l’écran. Null ailleurs.',
  },
  {
    name: 'useFound',
    use: 'const found = useFound()',
    about:
      'Dans la vue `found` : ref de { id, clientId }, l’entreprise trouvée à l’écran ; clientId reste null tant qu’elle n’est pas gardée.',
  },
  {
    name: 'useSale',
    use: 'const sale = useSale()',
    about:
      'Dans la vue `sale` : ref de { id, clientId, clientName }, la vente à l’écran. Le reste avec core.sales.get.',
  },
  {
    name: 'useUnsaved',
    use: 'useUnsaved(() => JSON.stringify(form) !== saved.value)',
    about: 'Vrai : quitter la page demande d’abord si on perd ce qui est écrit.',
  },
  {
    name: 'kept',
    use: "const draft = kept('draft', { subject: '', body: '' })",
    about:
      'ref gardée dans le navigateur de la personne, d’une visite à l’autre : un brouillon, un choix d’affichage. Le deuxième argument est sa valeur de départ. Ce qui compte vraiment va dans core.data.',
  },
  {
    name: 'usePlace',
    use: 'const place = usePlace()',
    about:
      'ref de { page, rest, query } : après ui.go("detail/12"), page vaut "detail" et rest ["12"].',
  },
  {
    name: 'useSettings',
    use: 'const settings = useSettings()',
    about: 'ref des réglages déclarés dans module.json.',
  },
  {
    name: 't',
    use: "t('{count:appel|appels} notés', { count })",
    about:
      'Le texte dans la langue de la personne. La traduction est dans locales/en.json (ou fr.json) : { "texte écrit ici": "sa traduction" } ; sans elle, le texte reste tel quel. {nom} pose une valeur, {count:un|plusieurs} le bon mot selon le nombre. Les noms de module.json s’y traduisent aussi.',
  },
  { name: 'money', use: 'money(12990) → « 129,90 € »', about: 'Des centimes en euros.' },
  {
    name: 'cents',
    use: "cents('12,50') → 1250",
    about: 'Un montant tapé dans un champ, en centimes ; null si ce n’en est pas un.',
  },
  { name: 'number', use: 'number(1234.5, 1)', about: 'Un nombre lisible, avec tant de décimales.' },
  { name: 'percent', use: 'percent(12.5) → « 12,5 % »', about: 'Un pourcentage.' },
  {
    name: 'date',
    use: "date('2026-03-01', 'weekday')",
    about:
      'Une date lisible. Style : short (2 déc. 2026, sans rien dire), long (2 décembre 2026), weekday (mercredi 2 décembre), weekdayShort (mer. 2 déc.), dayMonth (2 déc.), monthYear.',
  },
  {
    name: 'ago',
    use: 'ago(iso) → « il y a 3 jours »',
    about: 'Depuis combien de temps, ou dans combien.',
  },
  {
    name: 'moment',
    use: 'moment(iso) → « hier à 14 h 30 »',
    about: 'Un moment dans une phrase : aujourd’hui, hier, demain, ou le jour, et l’heure.',
  },
  { name: 'fileSize', use: 'fileSize(file.size) → « 1,2 Mo »', about: 'Le poids d’un fichier.' },
  { name: 'dateTime', use: 'dateTime(iso)', about: 'Une date et son heure.' },
  {
    name: 'month',
    use: "month('2026-03') → « mars 2026 »",
    about: 'Un mois lisible ; « déc. » avec month(value, "short").',
  },
  { name: 'today', use: 'today() → « 2026-03-01 »', about: 'Le jour d’aujourd’hui, AAAA-MM-JJ.' },
  { name: 'locale', use: "locale === 'fr'", about: 'La langue de la personne : « fr » ou « en ».' },
] as const satisfies readonly KitEntry[];

export type KitName =
  (typeof KIT_COMPONENTS)[number]['name'] | (typeof KIT_FUNCTIONS)[number]['name'];
export const KIT_NAMES: readonly KitName[] = [
  ...KIT_COMPONENTS.map(({ name }) => name),
  ...KIT_FUNCTIONS.map(({ name }) => name),
];

/** Dans `server.js` : pas d'écran, donc le core et ce qui répond */
export const SERVER_FUNCTIONS = [
  {
    name: 'core',
    use: 'await core.data.list({ collection })',
    about: 'Le même core que dans une page, sans core.ui.',
  },
  {
    name: 'on',
    use: "on('sale.changed', async ({ clientId, data }) => { … })",
    about: 'Réagit à un événement, même quand personne n’a le module ouvert.',
  },
  {
    name: 'action',
    use: "action('importer', async (input) => { … return { count } })",
    about: 'Ce que tes pages demandent avec core.server.run({ name, input }).',
  },
  {
    name: 'service',
    use: "service('total', async (input) => { … })",
    about:
      'Ce que les autres modules demandent avec core.modules.ask({ service: "<module>.total", input }).',
  },
  {
    name: 'task',
    use: "task('resume', 'day', async () => { … })",
    about: 'Un travail régulier : « hour » ou « day ».',
  },
] as const satisfies readonly KitEntry[];
export const SERVER_NAMES = SERVER_FUNCTIONS.map(({ name }) => name);

/** Icônes de l'application, pour `icon` et <Icon>. L'interface vérifie qu'elles existent. */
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
