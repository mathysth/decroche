/** Écrans de Trouver : ses recherches, leurs réglages, et ce qu'elles disent d'un client */
import { defineUiModule, tr } from '../../../sdk/ui';
import type { LeadOrigin } from '../shared/types';
import { DISCOVERY_SOURCES } from '../shared/types';
import FindView from './FindView.vue';
import { loadSearches, searching, searchesLoaded } from './searches';
import LearningsPage from './settings/learnings/LearningsPage.vue';
import RejectedPage from './settings/learnings/RejectedPage.vue';
import MinimumScore from './settings/MinimumScore.vue';
import SearchBudget from './settings/SearchBudget.vue';
import ComparisonPage from './settings/sources/ComparisonPage.vue';
import SourcePage from './settings/sources/SourcePage.vue';
import SourcesPage from './settings/sources/SourcesPage.vue';
import AddSourcePage from './settings/sources/own/AddSourcePage.vue';
import OwnSourcePage from './settings/sources/own/OwnSourcePage.vue';
import { SOURCE_NAMES } from './source-names';

const ROOT = '/find';

export default defineUiModule({
  id: 'find',
  services: {
    'find.ask_url': (request, count) =>
      `/find?${new URLSearchParams({ new: '1', ask: request, count: String(count) })}`,
  },
  navPages: [
    {
      to: ROOT,
      label: tr('Trouver'),
      icon: 'radar',
      after: ['assistant', 'clients'],
      words: tr('recherches candidats'),
      busy: () => (searching.value ? tr('recherche en cours') : null),
    },
  ],
  /**
   * Une seule page montée (viewKey) : la liste garde son défilement d'une recherche à l'autre.
   * /find : une nouvelle demande ; /find/12 : sa conversation, `?item=34` y ouvre ce candidat, `?view=all` le tableau.
   */
  routes: [
    {
      path: `${ROOT}/:id(\\d+)?`,
      component: FindView,
      meta: { title: tr('Trouver'), viewKey: 'find' },
    },
    {
      path: `${ROOT}/import`,
      component: FindView,
      meta: { title: tr('Importer un fichier'), viewKey: 'find' },
    },
  ],
  refresh: () => {
    if (!searchesLoaded.value || searching.value) void loadSearches();
  },
  moreClients: {
    to: ROOT,
    icon: 'radar',
    label: tr('Trouver d’autres clients'),
    firstLabel: tr('Trouver mes premiers clients'),
    command: tr('Chercher de nouveaux clients'),
    words: tr('recherche ia prospects trouver'),
  },
  scores: true,
  origin: (lead) => {
    const from = lead.modules.find as LeadOrigin | null | undefined;
    if (!from) return null;
    return {
      link: {
        label: tr('Trouvé par une recherche'),
        to: `${ROOT}/${from.searchId}?item=${from.itemId}`,
      },
      mapsUrl: from.googleMapsUrl,
    };
  },
  settingsPages: [
    {
      to: '/settings/learnings',
      label: tr('Ce qu’elle a appris'),
      adminOnly: true,
      words: tr('apprentissages consignes règles lieux écartés'),
      component: LearningsPage,
      after: 'instructions',
      children: [{ path: 'rejected', component: RejectedPage, title: tr('Lieux écartés') }],
    },
    {
      to: '/settings/sources',
      label: tr('Sources'),
      adminOnly: true,
      words: tr('google foursquare osm annuaires comparaison api métiers types'),
      component: SourcesPage,
      after: 'learnings',
      children: [
        { path: 'comparison', component: ComparisonPage, title: tr('Claude ou OpenAI ?') },
        ...DISCOVERY_SOURCES.map((source) => ({
          path: source,
          component: SourcePage,
          props: { source },
          title: SOURCE_NAMES[source],
        })),
        { path: 'add', component: AddSourcePage, title: tr('Ajouter une source') },
        { path: 'add/api', component: OwnSourcePage, title: tr('Ajouter une API') },
        { path: ':source', component: SourcePage, title: tr('Source') },
        { path: ':source/edit', component: OwnSourcePage, title: tr('Modifier une source') },
      ],
    },
  ],
  keys: () => [
    {
      env: 'FSQ_HF_TOKEN',
      name: 'Hugging Face',
      use: tr('Pour lire la base de Foursquare. Elle est gratuite.'),
      url: 'https://huggingface.co/settings/tokens',
    },
    {
      env: 'GOOGLE_PLACES_API_KEY',
      name: SOURCE_NAMES.google,
      use: tr('Pour compléter un téléphone ou un site'),
      url: 'https://console.cloud.google.com/google/maps-apis/credentials',
    },
  ],
  aiTasks: [
    {
      task: 'discoveryPlan',
      label: tr('Comprendre ta demande'),
      hint: tr('Un seul passage par recherche. Celles déjà créées gardent leurs modèles.'),
    },
    {
      task: 'discoverySearch',
      label: tr('Chercher sur le web'),
      hint: tr('Tout ce qui se cherche sur le web'),
    },
    {
      task: 'verification',
      label: tr('Vérifier un lieu trouvé'),
      hint: tr('Tes critères et ses coordonnées'),
    },
    {
      task: 'learning',
      label: tr('Apprendre de tes choix'),
      hint: tr('Tirer des consignes des lieux que tu écartes, quand tu le demandes'),
    },
  ],
  slots: { 'budget-cells': SearchBudget, 'budget-more': MinimumScore },
});
