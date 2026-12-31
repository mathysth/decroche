import { defineUiModule, tr } from '../../../sdk/ui';
import EntryReview from './EntryReview.vue';
import LeadRefusalExtras from './LeadRefusalExtras.vue';
import RefusalsPage from './RefusalsPage.vue';
import SynthesisPage from './SynthesisPage.vue';

export default defineUiModule({
  id: 'refusals',
  salesPages: [
    {
      to: '/sales/refusals',
      label: tr('Refus'),
      icon: 'ban',
      hint: tr('Pourquoi ils disent non'),
      adminOnly: true,
      words: tr('objections perdus raisons'),
      component: RefusalsPage,
      after: ['competitors', 'contracts', 'deals'],
      children: [{ path: 'synthesis', component: SynthesisPage, title: tr('Synthèse des refus') }],
    },
  ],
  slots: { 'thread-entry': EntryReview, 'thread-end': LeadRefusalExtras },
  hints: {
    'ai-note': tr('Inclure dans la reformulation IA'),
    'ai-refusal-note': tr('Inclure dans la synthèse des refus'),
  },
});
