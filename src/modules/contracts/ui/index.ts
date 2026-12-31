import { defineUiModule, tr } from '../../../sdk/ui';
import { contractOf } from '../shared/contracts';
import ContractPage from './ContractPage.vue';
import ContractsPage from './ContractsPage.vue';
import { journal } from './journal';
import SaleContract from './SaleContract.vue';

export default defineUiModule({
  id: 'contracts',
  salesPages: [
    {
      to: '/sales/contracts',
      label: tr('Contrats'),
      icon: 'signature',
      adminOnly: true,
      component: ContractsPage,
      after: 'deals',
    },
  ],
  routes: [
    {
      path: '/sales/contracts/:id(\\d+)',
      component: ContractPage,
      props: (route) => ({ saleId: Number(route.params.id) }),
      meta: { title: tr('Contrat de prestation'), adminOnly: true },
    },
  ],
  saleLinks: (sale) => [
    {
      key: 'open',
      label: contractOf(sale) ? tr('Ouvrir le contrat') : tr('Rédiger un contrat'),
      icon: 'file',
      adminOnly: true,
      to: `/sales/contracts/${sale.id}`,
    },
  ],
  slots: { 'sale-card': SaleContract },
  journal,
});
