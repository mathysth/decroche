import { defineUiModule, tr } from '../../../sdk/ui';
import CallsPage from './CallsPage.vue';
import PersonCallsPage from './PersonCallsPage.vue';

export default defineUiModule({
  id: 'call-stats',
  salesPages: [
    {
      to: '/sales/calls',
      label: tr('Appels passés'),
      icon: 'phone',
      hint: tr('Par jour et par personne'),
      words: tr('statistiques activité'),
      component: CallsPage,
      after: 'refusals',
      children: [
        { path: ':person(\\d+|none)', component: PersonCallsPage, title: tr('Appels passés') },
      ],
    },
  ],
});
