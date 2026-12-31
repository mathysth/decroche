import { defineUiModule, tr } from '../../../sdk/ui';
import CandidateCompetitor from './CandidateCompetitor.vue';
import CompetitorPage from './CompetitorPage.vue';
import CompetitorsPage from './CompetitorsPage.vue';
import { competitors, linkedTo, loadCompetitors } from './competitors';
import LeadCompetitor from './LeadCompetitor.vue';

export default defineUiModule({
  id: 'competitors',
  aiTasks: [
    {
      task: 'discoverySearch',
      label: tr('Chercher sur le web'),
      hint: tr('Tout ce qui se cherche sur le web'),
    },
  ],
  salesPages: [
    {
      to: '/sales/competitors',
      label: tr('Concurrents'),
      icon: 'binoculars',
      hint: tr('Leurs prix et leurs clients'),
      words: tr('privateaser logiciels'),
      component: CompetitorsPage,
      after: ['pricing', 'expenses', 'contracts', 'deals'],
      children: [{ path: ':id(\\d+)', component: CompetitorPage, title: tr('Concurrent') }],
    },
  ],
  leadCards: [
    {
      key: 'linked',
      label: tr('Déjà chez'),
      component: LeadCompetitor,
      after: 'follow-up',
      joins: true,
    },
  ],
  slots: { 'find.candidate_prep': CandidateCompetitor },
  columns: [
    {
      key: 'competitors',
      label: tr('Déjà chez'),
      width: 150,
      text: (lead) => linkedTo(lead).names.join(', '),
    },
  ],
  filters: [
    {
      key: 'competitor',
      label: tr('Déjà chez'),
      options: () => competitors.value.map(({ id, name }) => ({ value: id, label: name })),
      values: (lead) => linkedTo(lead).ids,
      say: (name) => tr('Chez {name}', { name }),
      param: 'competitor',
      load: loadCompetitors,
    },
  ],
});
