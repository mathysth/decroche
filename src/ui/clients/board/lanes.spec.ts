import { describe, expect, it } from 'vitest';

import { lead } from '../../lead-fixture';
import { steps } from '../../pipeline';
import { lanesOf, type Moved } from './lanes';

const LIST = [
  lead({ id: 1, status: 'a_appeler' }),
  lead({ id: 2, status: 'interesse' }),
  lead({ id: 3, status: 'a_appeler' }),
  lead({ id: 4, status: 'statut-inconnu' }),
];
const idsBy = (moved: Moved = { id: 0, to: null }) =>
  Object.fromEntries(
    lanesOf(LIST, steps.value, moved).map(({ step, leads }) => [step.key, leads.map((l) => l.id)]),
  );

describe('colonnes des étapes', () => {
  it('range chaque client dans son étape, dans l’ordre de la liste', () => {
    expect(idsBy()).toMatchObject({ new: [1, 3, 4], interested: [2], lost: [] });
  });

  it('met le client déplacé en tête de l’étape choisie sans attendre le serveur', () => {
    expect(idsBy({ id: 3, to: 'interested' })).toMatchObject({ new: [1, 4], interested: [3, 2] });
    // Le serveur a répondu : son statut décide, il reste en tête
    expect(idsBy({ id: 3, to: null })).toMatchObject({ new: [3, 1, 4], interested: [2] });
  });
});
