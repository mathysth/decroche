import { defineUiModule, tr } from '../../../sdk/ui';

import { leadCards } from './client-cards';
import EntryPage from './EntryPage.vue';
import { customModules, iconOf, NEW_PAGE, pageOf } from './modules';
import ModulePage from './ModulePage.vue';
import CreateButton from './settings/CreateButton.vue';
import EditModulePage from './settings/EditModulePage.vue';
import NewModulePage from './settings/NewModulePage.vue';
import OwnModules from './settings/OwnModules.vue';
import { commands } from './search';

const MODULE = '/custom/:module(own-[a-z0-9]{8})';

export default defineUiModule({
  id: 'custom',
  /** Relu à chaque changement : un module créé entre dans le menu tout de suite */
  get navPages() {
    return customModules.value.map(({ id, name, plural, icon, category }) => ({
      to: pageOf(id),
      label: name,
      icon: iconOf(icon),
      category,
      words: plural,
    }));
  },
  get leadCards() {
    return leadCards();
  },
  commands,
  slots: { 'modules-actions': CreateButton, 'modules-top': OwnModules },
  routes: [
    {
      path: NEW_PAGE,
      component: NewModulePage,
      meta: { title: tr('Créer un module'), adminOnly: true },
    },
    {
      path: MODULE,
      component: ModulePage,
      props: true,
      meta: { title: tr('Modules') },
    },
    {
      path: `${MODULE}/:entry(\\d+)`,
      component: EntryPage,
      props: (route) => ({
        module: String(route.params.module),
        entry: Number(route.params.entry),
      }),
      meta: { title: tr('Modules') },
    },
    {
      path: `${MODULE}/edit`,
      component: EditModulePage,
      props: true,
      meta: { title: tr('Modifier le module'), adminOnly: true },
    },
  ],
});
