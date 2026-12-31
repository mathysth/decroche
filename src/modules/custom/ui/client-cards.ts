/** Un bloc chez chaque client, par module qui a un champ « client » */
import { defineComponent, h, type Component } from 'vue';

import type { LeadCard } from '../../../sdk/ui';

import { fieldsOf } from '../shared/definition';
import ClientEntries from './ClientEntries.vue';
import { customModules } from './modules';

/** Le même composant d'une fois sur l'autre : un autre ferait redessiner la page du client */
const cards = new Map<string, Component>();
function cardOf(id: string): Component {
  if (!cards.has(id))
    cards.set(
      id,
      defineComponent({ name: 'CustomCard', setup: () => () => h(ClientEntries, { id }) }),
    );
  return cards.get(id)!;
}

export const leadCards = (): LeadCard[] =>
  customModules.value
    .filter((module) => fieldsOf(module, 'client').length)
    .map(({ id, name }) => ({ key: id, label: name, component: cardOf(id), after: 'follow-up' }));
