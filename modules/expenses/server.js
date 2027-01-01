/** What the rest of Décroche can ask for: the assistant adds an expense dictated to it */
import { action, core } from 'decroche';

import { clean } from './expenses.js';

action('add', (input) => core.data.create({ collection: 'expenses', data: clean(input) }));
