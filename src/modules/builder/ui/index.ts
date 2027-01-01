import { defineComponent, h, type Component } from 'vue';

import { defineUiModule, tr, trServer } from '../../../sdk/ui';

import AppPage from './AppPage.vue';
import {
  fieldColumns,
  fieldFilters,
  iconOf,
  journal,
  liveApps,
  NEW_LIST_PAGE,
  NEW_PAGE,
  pageOf,
} from './apps';
import ClientApp from './ClientApp.vue';
import FoundApps from './FoundApps.vue';
import SaleApps from './SaleApps.vue';
import CreateButton from './CreateButton.vue';
import EditorPage from './editor/EditorPage.vue';
import NewAppPage from './NewAppPage.vue';
import NewListPage from './NewListPage.vue';
import OwnApps from './OwnApps.vue';
import ShippedActions from './ShippedActions.vue';

/** The same component from one time to the next: another one would redraw the client's page */
const views = new Map<string, Component>();
function clientView(id: string, tab: boolean): Component {
  const key = `${id}:${tab}`;
  if (!views.has(key))
    views.set(
      key,
      defineComponent({ name: 'AppCard', setup: () => () => h(ClientApp, { id, tab }) }),
    );
  return views.get(key)!;
}

export default defineUiModule({
  id: 'builder',
  /** Read again on every change: a published module enters the menu right away */
  get navPages() {
    return liveApps.value.flatMap(({ id, name, icon, category, pages }) =>
      pages
        .filter(({ menu }) => menu !== false)
        .map((page) => ({
          to: pageOf(id, page.path),
          label: trServer(page.label),
          icon: iconOf(page.icon ?? icon),
          category: category ?? undefined,
          after: page.after,
          words: [name, page.words].map((text) => trServer(text ?? '')).join(' '),
        })),
    );
  },
  get leadCards() {
    return liveApps.value.flatMap(({ id, client }) =>
      client && !client.tab
        ? [
            {
              key: id,
              label: trServer(client.label),
              component: clientView(id, false),
              after: 'follow-up',
            },
          ]
        : [],
    );
  },
  get leadPages() {
    return liveApps.value.flatMap(({ id, icon, client }) =>
      client?.tab
        ? [
            {
              path: id,
              label: trServer(client.label),
              icon: iconOf(icon),
              component: clientView(id, true),
              after: 'notes',
            },
          ]
        : [],
    );
  },
  get columns() {
    return fieldColumns.value;
  },
  get filters() {
    return fieldFilters.value;
  },
  saleLinks: (sale) =>
    liveApps.value.flatMap(({ id, icon, pages, sale: place }) => {
      const menu = place?.menu;
      // Its page may be reserved for administrators
      if (!menu || !pages.some(({ path }) => path === menu.page)) return [];
      const label = sale.modules?.[id] ? menu.label : (menu.empty ?? menu.label);
      const to = pageOf(id, [menu.page, sale.id].filter(Boolean).join('/'));
      return [{ key: id, label: trServer(label), icon: iconOf(icon), to }];
    }),
  get journal() {
    return journal.value;
  },
  aiTasks: [
    {
      task: 'discoverySearch',
      label: tr('Chercher sur le web'),
      hint: tr('Tout ce qui se cherche sur le web'),
    },
  ],
  slots: {
    'find.candidate_prep': FoundApps,
    'sale-card': SaleApps,
    'modules-actions': CreateButton,
    'modules-top': OwnApps,
    'module-actions': ShippedActions,
  },
  routes: [
    {
      path: NEW_PAGE,
      component: NewAppPage,
      meta: { title: tr('Créer un module'), adminOnly: true },
    },
    {
      path: NEW_LIST_PAGE,
      component: NewListPage,
      meta: { title: tr('Une liste à remplir'), adminOnly: true },
    },
    {
      path: '/modules/:module([a-z0-9-]+)/edit',
      component: EditorPage,
      props: true,
      meta: { title: tr('Modifier le module'), adminOnly: true },
    },
    {
      path: '/m/:module([a-z0-9-]+)/:rest(.*)*',
      component: AppPage,
      // From one page of a module to another, its frame stays: nothing reloads
      meta: { title: tr('Modules'), viewKey: 'module' },
    },
  ],
});
