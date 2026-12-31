import { defineUiModule, moduleStatus, tr } from '../../../sdk/ui';
import type { InboxStatus } from '../shared/inbox';
import InboxView from './InboxView.vue';
import { NEW_MAIL, ROOT } from './mail';

export default defineUiModule({
  id: 'inbox',
  navPages: [
    {
      to: ROOT,
      label: tr('E-mails'),
      icon: 'mail',
      after: 'clients',
      words: tr('boîte de réception messages reçus envoyés brouillons mail courrier'),
      shown: () => !!moduleStatus<InboxStatus>('inbox')?.hasMailbox,
    },
  ],
  routes: [
    {
      path: NEW_MAIL,
      component: InboxView,
      props: { writing: true },
      meta: { title: tr('Nouvel e-mail'), viewKey: 'inbox' },
    },
    {
      // /inbox/2/145 : le message 145 de la boîte 2 ; /inbox/sent/2/145 : le même, dans les envoyés
      path: `${ROOT}/:view(sent|unsent)?/:box(\\d+)?/:uid(\\d+)?`,
      component: InboxView,
      meta: { title: tr('E-mails'), viewKey: 'inbox' },
    },
  ],
});
