import type { RouteRecordRaw } from 'vue-router';

import { tr } from '../../shared/i18n';
import SectionLayout from '../layout/SectionLayout.vue';
import AccountsPage from './accounts/AccountsPage.vue';
import BusinessPage from './business/BusinessPage.vue';
import DataPage from './data/DataPage.vue';
import DeletedClientsPage from './deleted-clients/DeletedClientsPage.vue';
import DoNotContactPage from './do-not-contact/DoNotContactPage.vue';
import InstructionsPage from './instructions/InstructionsPage.vue';
import JournalPage from './journal/JournalPage.vue';
import LayoutPage from './layout/LayoutPage.vue';
import AddMailboxPage from './mailboxes/AddMailboxPage.vue';
import MailboxesPage from './mailboxes/MailboxesPage.vue';
import MailboxPage from './mailboxes/MailboxPage.vue';
import ModelsPage from './models/ModelsPage.vue';
import OutboxPage from './outbox/OutboxPage.vue';
import { SETTINGS_ROOT, settingsPages } from './pages';
import ProductsPage from './products/ProductsPage.vue';
import ProfilePage from './profile/ProfilePage.vue';
import ModulesPage from './modules/ModulesPage.vue';
import StatusesPage from './statuses/StatusesPage.vue';
import TagsPage from './tags/TagsPage.vue';

/** Réservée aux administrateurs, comme son entrée dans `pages.ts` */
const admin = (title: string) => ({ title, adminOnly: true });

export const settingsRoutes: RouteRecordRaw[] = [
  {
    path: SETTINGS_ROOT,
    // Les modules y ajoutent leurs pages (modules/routes.ts)
    name: 'settings',
    component: SectionLayout,
    props: () => ({ title: tr('Réglages'), root: SETTINGS_ROOT, groups: settingsPages.value }),
    meta: { title: tr('Réglages'), viewKey: 'settings' },
    children: [
      { path: 'profile', component: ProfilePage, meta: { title: tr('Mon compte') } },
      { path: 'accounts', component: AccountsPage, meta: admin(tr('Équipe')) },
      { path: 'statuses', component: StatusesPage, meta: admin(tr('Étapes et statuts')) },
      { path: 'tags', component: TagsPage, meta: admin(tr('Étiquettes')) },
      { path: 'products', component: ProductsPage, meta: admin(tr('Ce que tu vends')) },
      {
        path: 'do-not-contact',
        component: DoNotContactPage,
        meta: admin(tr('Ne plus contacter')),
      },
      {
        path: 'deleted-clients',
        component: DeletedClientsPage,
        meta: { title: tr('Clients supprimés') },
      },
      { path: 'outbox', component: OutboxPage, meta: { title: tr('Envois automatiques') } },
      { path: 'mailboxes', component: MailboxesPage, meta: admin(tr('Boîtes d’envoi')) },
      { path: 'mailboxes/new', component: AddMailboxPage, meta: admin(tr('Ajouter une boîte')) },
      { path: 'mailboxes/:id(\\d+)', component: MailboxPage, meta: admin(tr('Boîte d’envoi')) },
      { path: 'business', component: BusinessPage, meta: admin(tr('Mon activité')) },
      { path: 'instructions', component: InstructionsPage, meta: admin(tr('Instructions')) },
      { path: 'models', component: ModelsPage, meta: admin(tr('Modèles et budget')) },
      { path: 'modules', component: ModulesPage, meta: admin(tr('Modules')) },
      { path: 'layout', component: LayoutPage, meta: { title: tr('Menu, onglets et blocs') } },
      { path: 'journal', component: JournalPage, meta: admin(tr('Journal')) },
      { path: 'data', component: DataPage, meta: admin(tr('Sauvegardes et export')) },
    ],
  },
];
