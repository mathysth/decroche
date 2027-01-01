/**
 * Décroche addresses: /clients, /agenda, /sales, /settings, /all for all modules, /menu for organizing, and /brand for
 * the style guide. Each area declares its pages in its folder, each module its own (modules/routes.ts). Old addresses
 * still lead to the right place (saved links, bookmarks, e-mails).
 */
import { nextTick } from 'vue';
import {
  createMemoryHistory,
  createRouter,
  createWebHistory,
  type RouteLocation,
  type RouteLocationRaw,
  type RouteRecordRaw,
} from 'vue-router';

import { tr } from '../shared/i18n';
import { agendaRoutes } from './agenda/routes';
import { brandRoutes } from './brand/routes';
import { clientsRoutes } from './clients/routes';
import { toast } from './feedback';
import { menuRoutes } from './layout/routes';
import { salesRoutes } from './sales/routes';
import { revealInScrollArea } from './scroll';
import { isAdmin } from './session';
import { settingsRoutes } from './settings/routes';

const HOME = '/clients';

/* ---- Old addresses --------------------------------------------------------------------------------------------------- */
/** Tabs of the old record: texts and the log are in the conversation */
const LEAD_PAGES: Record<string, string> = {
  record: '/record',
  fiche: '/record',
  sales: '/sales',
  texts: '/discussion',
  journal: '/discussion',
};
function leadPath(id: unknown, tab: unknown): string {
  return `/clients/${String(id)}${typeof tab === 'string' ? (LEAD_PAGES[tab] ?? '') : ''}`;
}
/** Parts of the old “Data & budget” page */
const DATA_PAGES: Record<string, string> = {
  '#modeles': '/settings/models',
  '#envoi': '/settings/mailboxes',
};
const moved = (path: string, to: string | ((from: RouteLocation) => RouteLocationRaw)) => ({
  path,
  redirect:
    typeof to === 'string'
      ? (from: RouteLocation) => ({ path: to, query: from.query, hash: '' })
      : to,
});
const oldRoutes: RouteRecordRaw[] = [
  moved('/today', HOME),
  moved('/a-appeler', HOME),
  moved('/session', ({ query }) => ({ path: HOME, query: { ...query, run: '1' } })),
  moved('/prospects', ({ query }) =>
    // `client`: preview opened in the list
    Number(query.client) > 0
      ? { path: leadPath(query.client, null), query: {} }
      : { path: HOME, query: query.segment ? query : { filter: 'all', ...query } },
  ),
  moved('/prospects/:id(\\d+)', ({ params, query }) => ({
    path: leadPath(params.id, query.tab),
    query: {},
  })),
  moved('/outbox', '/settings/outbox'),
  moved('/import', '/clients/import'),
  moved('/recherche', '/find'),
  moved(
    '/recherche/:id(\\d+)/:review(review)?',
    ({ params, query: { item, candidat, view, filter } }) => {
      // The list review and its filters became the board; “To approve” is what gets sorted on arrival
      const inTable = view === 'list' || (filter && filter !== 'review');
      return {
        path: `/find/${String(params.id)}`,
        query: { item: item ?? candidat, ...(inTable ? { view: 'all', filter } : {}) },
      };
    },
  ),
  moved('/ne-plus-contacter', '/settings/do-not-contact'),
  moved('/apprentissages', '/settings/learnings'),
  ...['/refusals', '/sales/refusals'].map((path) => moved(path, '/m/refusals')),
  moved('/sales/refusals/synthesis', '/m/refusals/synthesis'),
  moved('/ai-instructions', '/settings/instructions'),
  moved('/sources', ({ hash }) =>
    hash === '#reglages'
      ? { path: '/settings/models', hash: '#keys' }
      : { path: '/settings/sources', hash: '' },
  ),
  moved('/calls', '/m/call-stats'),
  moved('/sales/calls', '/m/call-stats'),
  moved('/sales/calls/:person(\\d+|none)', ({ params }) => ({
    path: `/m/call-stats/person/${String(params.person)}`,
  })),
  moved('/sales/expenses', '/m/expenses'),
  moved('/sales/contracts', '/m/contracts'),
  moved('/sales/contracts/:sale(\\d+)', ({ params, query }) => ({
    path: `/m/contracts/contract/${String(params.sale)}`,
    query,
  })),
  moved('/documents/:client(\\d+)?', ({ params }) => ({
    path: ['/m/documents', params.client].filter(Boolean).join('/'),
  })),
  // A message keeps its link: /inbox/2/145, /inbox/sent/2/145
  moved('/inbox/:rest(.*)*', ({ params }) => ({
    path: ['/m/inbox', params.rest ?? []].flat().join('/'),
  })),
  moved('/pricing', '/sales/pricing'),
  moved('/statuses', '/settings/statuses'),
  moved('/products', '/settings/products'),
  moved('/tags', '/settings/tags'),
  // Their records have changed numbers
  ...['/competitors', '/competitors/:id', '/sales/competitors', '/sales/competitors/:id'].map(
    (path) => moved(path, '/m/competitors'),
  ),
  moved('/donnees', ({ hash }) => ({ path: DATA_PAGES[hash] ?? '/settings/data', hash: '' })),
  moved('/accounts', () => (isAdmin.value ? '/settings/accounts' : '/settings/profile')),
];

export const router = createRouter({
  // Without a window (tests), addresses stay in memory
  history: typeof window === 'undefined' ? createMemoryHistory() : createWebHistory(),
  // Each area scrolls on its own, never the window
  scrollBehavior: () => false,
  routes: [
    { path: '/', redirect: HOME },
    ...clientsRoutes,
    ...agendaRoutes,
    ...salesRoutes,
    ...settingsRoutes,
    ...menuRoutes,
    ...brandRoutes,
    ...oldRoutes,
    { path: '/:pathMatch(.*)*', redirect: HOME },
  ],
});

/** Pages reserved for administrators: the server also refuses their calls */
router.beforeEach((to) => (to.meta.adminOnly && !isAdmin.value ? HOME : true));

/** Even older address, `?prospect=<id>&onglet=…`: to their conversation */
router.beforeEach((to) => {
  const id = Number(to.query.prospect);
  if (!Number.isInteger(id) || id <= 0) return true;
  return { path: leadPath(id, to.query.onglet), replace: true };
});

/** A file that fails to load, as reported by Chrome and Firefox, by Safari (the next two), and by Vite for CSS */
const NOT_LOADED =
  /dynamically imported module|importing a module script|JavaScript MIME type|preload CSS/i;
/** Page loaded on demand (the style guide): offline, or the app changed since it was opened */
router.onError((error: unknown, to) => {
  if (!NOT_LOADED.test(String(error))) return;
  toast(
    tr('Cette page ne s’ouvre pas : tu es hors ligne, ou Décroche vient d’être mis à jour.'),
    'danger',
    undefined,
    { label: tr('Recharger'), run: () => window.location.assign(to.fullPath) },
  );
});

/** Tab title: “Clients | Décroche” */
export function setPageTitle(title: string): void {
  document.title = tr('{title} | Décroche', { title });
}

/** The targeted section (/settings/models#keys) may only appear once the data is read: two seconds at most */
function scrollToHash(hash: string, deadline = performance.now() + 2000): void {
  const target = document.getElementById(hash.slice(1));
  if (target) revealInScrollArea(target);
  else if (performance.now() < deadline) requestAnimationFrame(() => scrollToHash(hash, deadline));
}

router.afterEach((to, from, failure) => {
  if (failure) return;
  // Same page, other parameters: it may have given itself a more precise title (the client's name)
  if (to.path !== from.path) setPageTitle(String(to.meta.title));
  if (to.hash) void nextTick(() => scrollToHash(to.hash));
});
