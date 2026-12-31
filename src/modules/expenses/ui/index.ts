import { defineUiModule, tr } from '../../../sdk/ui';
import ExpensesPage from './ExpensesPage.vue';

export default defineUiModule({
  id: 'expenses',
  salesPages: [
    {
      to: '/sales/expenses',
      label: tr('Dépenses'),
      icon: 'wallet',
      hint: tr('Coût mensuel et sorties prévues'),
      adminOnly: true,
      component: ExpensesPage,
      after: ['contracts', 'deals'],
    },
  ],
});
