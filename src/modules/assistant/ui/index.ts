/** Écrans de l'assistant : sa page, son panneau à droite des autres pages, et sa ligne dans ⌘K */
import { defineUiModule, openPanel, tr } from '../../../sdk/ui';
import AssistantBeside from './AssistantBeside.vue';
import AssistantView from './AssistantView.vue';
import { question } from './conversations';

const ROOT = '/assistant';
/** Ce qui est tapé devient la question, prête à envoyer. Sa page l'affiche déjà quand elle est ouverte. */
function ask(typed: string): void {
  question.value = typed;
  openPanel('assistant');
}

export default defineUiModule({
  id: 'assistant',
  navPages: [
    {
      to: ROOT,
      label: tr('Assistant'),
      icon: 'sparkles',
      after: 'agenda',
      words: tr('ia chat question conversations'),
    },
  ],
  routes: [
    {
      // /assistant : une nouvelle conversation ; /assistant/12 : une d'avant
      path: `${ROOT}/:id(\\d+)?`,
      component: AssistantView,
      meta: { title: tr('Assistant'), viewKey: 'assistant' },
    },
  ],
  panel: {
    label: tr('Demander à l’assistant'),
    icon: 'sparkles',
    shortcut: 'j',
    component: AssistantBeside,
    page: ROOT,
  },
  commands: (typed) => ({
    title: tr('Assistant'),
    entries: [
      {
        key: 'ask',
        label: tr('Demander « {text} »', { text: typed }),
        icon: 'sparkles',
        run: () => ask(typed),
      },
    ],
  }),
});
