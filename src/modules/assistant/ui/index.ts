/** The assistant's screens: its page, its panel to the right of other pages, and its line in ⌘K */
import { defineUiModule, openPanel, tr } from '../../../sdk/ui';
import AssistantBeside from './AssistantBeside.vue';
import AssistantView from './AssistantView.vue';
import { question } from './conversations';

const ROOT = '/assistant';
/** What is typed becomes the question, ready to send. Its page already shows it when it is open. */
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
      // /assistant: a new conversation; /assistant/12: an earlier one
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
