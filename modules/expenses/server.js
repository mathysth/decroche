/** Ce que le reste de Décroche peut demander : l'assistant note une dépense qu'on lui dicte */
import { action, core } from 'decroche';

import { clean } from './expenses.js';

action('add', (input) => core.data.create({ collection: 'expenses', data: clean(input) }));
