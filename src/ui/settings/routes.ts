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

/** Reserved for administrators, like its entry in `pages.ts` */
const admin = (title: string) => ({ title, adminOnly: true });

export const settingsRoutes: RouteRecordRaw[] = [
  {
    path: SETTINGS_ROOT,
    // Modules add their pages to it (modules/routes.ts)
    name: 'settings',
    component: SectionLayout,
    props: () => ({ title: tr('Settings'), root: SETTINGS_ROOT, groups: settingsPages.value }),
    meta: { title: tr('Settings'), viewKey: 'settings' },
    children: [
      { path: 'profile', component: ProfilePage, meta: { title: tr('My account') } },
      { path: 'accounts', component: AccountsPage, meta: admin(tr('Team')) },
      { path: 'statuses', component: StatusesPage, meta: admin(tr('Steps and statuses')) },
      { path: 'tags', component: TagsPage, meta: admin(tr('Labels')) },
      { path: 'products', component: ProductsPage, meta: admin(tr('What you sell')) },
      {
        path: 'do-not-contact',
        component: DoNotContactPage,
        meta: admin(tr('Do not contact')),
      },
      {
        path: 'deleted-clients',
        component: DeletedClientsPage,
        meta: { title: tr('Deleted clients') },
      },
      { path: 'outbox', component: OutboxPage, meta: { title: tr('Automatic sending') } },
      { path: 'mailboxes', component: MailboxesPage, meta: admin(tr('Sending mailboxes')) },
      { path: 'mailboxes/new', component: AddMailboxPage, meta: admin(tr('Add a mailbox')) },
      { path: 'mailboxes/:id(\\d+)', component: MailboxPage, meta: admin(tr('Sending mailbox')) },
      { path: 'business', component: BusinessPage, meta: admin(tr('My business')) },
      { path: 'instructions', component: InstructionsPage, meta: admin(tr('Instructions')) },
      { path: 'models', component: ModelsPage, meta: admin(tr('Models and budget')) },
      { path: 'modules', component: ModulesPage, meta: admin(tr('Modules')) },
      { path: 'layout', component: LayoutPage, meta: { title: tr('Menu, tabs and blocks') } },
      { path: 'journal', component: JournalPage, meta: admin(tr('Journal')) },
      { path: 'data', component: DataPage, meta: admin(tr('Backups and export')) },
    ],
  },
];
