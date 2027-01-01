/** Find screens: its searches, their settings, and what they say about a client */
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
      label: tr('Find'),
      icon: 'radar',
      after: 'clients',
      words: tr('searches candidates prospecting'),
      busy: () => (searching.value ? tr('search in progress') : null),
    },
  ],
  /**
   * A single mounted page (viewKey): the list keeps its scroll position from one search to another. /find: a new
   * request; /find/12: its conversation, `?item=34` opens that candidate there, `?view=all` the table.
   */
  routes: [
    {
      path: `${ROOT}/:id(\\d+)?`,
      component: FindView,
      meta: { title: tr('Find'), viewKey: 'find' },
    },
    {
      path: `${ROOT}/import`,
      component: FindView,
      meta: { title: tr('Import a file'), viewKey: 'find' },
    },
  ],
  refresh: () => {
    if (!searchesLoaded.value || searching.value) void loadSearches();
  },
  moreClients: {
    to: ROOT,
    icon: 'radar',
    label: tr('Find more clients'),
    firstLabel: tr('Find my first clients'),
    command: tr('Look for new clients'),
    words: tr('search ai prospects leads find prospecting'),
  },
  scores: true,
  origin: (lead) => {
    const from = lead.modules.find as LeadOrigin | null | undefined;
    if (!from) return null;
    return {
      link: {
        label: tr('Found by a search'),
        to: `${ROOT}/${from.searchId}?item=${from.itemId}`,
      },
      mapsUrl: from.googleMapsUrl,
    };
  },
  settingsPages: [
    {
      to: '/settings/learnings',
      label: tr('What it has learnt'),
      adminOnly: true,
      words: tr('learnings rules rejected places'),
      component: LearningsPage,
      after: 'instructions',
      children: [{ path: 'rejected', component: RejectedPage, title: tr('Rejected places') }],
    },
    {
      to: '/settings/sources',
      label: tr('Sources'),
      adminOnly: true,
      words: tr('google foursquare osm directories comparison api trades types'),
      component: SourcesPage,
      after: 'learnings',
      children: [
        { path: 'comparison', component: ComparisonPage, title: tr('Claude or OpenAI?') },
        ...DISCOVERY_SOURCES.map((source) => ({
          path: source,
          component: SourcePage,
          props: { source },
          title: SOURCE_NAMES[source],
        })),
        { path: 'add', component: AddSourcePage, title: tr('Add a source') },
        { path: 'add/api', component: OwnSourcePage, title: tr('Add an API') },
        { path: ':source', component: SourcePage, title: tr('Source') },
        { path: ':source/edit', component: OwnSourcePage, title: tr('Edit a source') },
      ],
    },
  ],
  keys: () => [
    {
      env: 'FSQ_HF_TOKEN',
      name: 'Hugging Face',
      use: tr('To read the Foursquare database. It’s free.'),
      url: 'https://huggingface.co/settings/tokens',
    },
    {
      env: 'GOOGLE_PLACES_API_KEY',
      name: SOURCE_NAMES.google,
      use: tr('To add a missing phone number or website'),
      url: 'https://console.cloud.google.com/google/maps-apis/credentials',
    },
  ],
  aiTasks: [
    {
      task: 'discoveryPlan',
      label: tr('Understanding your request'),
      hint: tr('Only once per search. Searches you’ve already created keep their models.'),
    },
    {
      task: 'discoverySearch',
      label: tr('Searching the web'),
      hint: tr('Everything searched on the web'),
    },
    {
      task: 'verification',
      label: tr('Checking a place it found'),
      hint: tr('Your criteria and its contact details'),
    },
    {
      task: 'learning',
      label: tr('Learning from your choices'),
      hint: tr('Drawing rules from the places you reject, when you ask for it'),
    },
  ],
  slots: { 'budget-cells': SearchBudget, 'budget-more': MinimumScore },
});
