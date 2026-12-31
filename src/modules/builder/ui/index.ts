import { defineComponent, h, type Component } from 'vue';

import { defineUiModule, tr, trServer } from '../../../sdk/ui';

import AppPage from './AppPage.vue';
import { fieldColumns, fieldFilters, iconOf, liveApps, NEW_PAGE, pageOf } from './apps';
import ClientApp from './ClientApp.vue';
import FoundApps from './FoundApps.vue';
import CreateButton from './CreateButton.vue';
import EditorPage from './editor/EditorPage.vue';
import NewAppPage from './NewAppPage.vue';
import OwnApps from './OwnApps.vue';
import ShippedActions from './ShippedActions.vue';

/** Le même composant d'une fois sur l'autre : un autre ferait redessiner la page du client */
const cards = new Map<string, Component>();
function cardOf(id: string): Component {
  if (!cards.has(id))
    cards.set(id, defineComponent({ name: 'AppCard', setup: () => () => h(ClientApp, { id }) }));
  return cards.get(id)!;
}

export default defineUiModule({
  id: 'builder',
  /** Relu à chaque changement : un module mis en ligne entre dans le menu tout de suite */
  get navPages() {
    return liveApps.value.flatMap(({ id, name, icon, category, pages }) =>
      pages
        .filter(({ menu }) => menu !== false)
        .map((page) => ({
          to: pageOf(id, page.path),
          label: trServer(page.label),
          icon: iconOf(page.icon ?? icon),
          category: category ?? undefined,
          words: trServer(name),
        })),
    );
  },
  get leadCards() {
    return liveApps.value.flatMap(({ id, client }) =>
      client
        ? [{ key: id, label: trServer(client.label), component: cardOf(id), after: 'follow-up' }]
        : [],
    );
  },
  get columns() {
    return fieldColumns.value;
  },
  get filters() {
    return fieldFilters.value;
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
      path: '/modules/:module([a-z0-9-]+)/edit',
      component: EditorPage,
      props: true,
      meta: { title: tr('Modifier le module'), adminOnly: true },
    },
    {
      path: '/m/:module([a-z0-9-]+)/:rest(.*)*',
      component: AppPage,
      meta: { title: tr('Modules') },
    },
  ],
});
