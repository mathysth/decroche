import { describe, expect, it } from 'vitest';

import { lead } from '../../lead-fixture';
import { steps } from '../../pipeline';
import { lanesOf, type Moved } from './lanes';

const LIST = [
  lead({ id: 1, status: 'to_call' }),
  lead({ id: 2, status: 'interested' }),
  lead({ id: 3, status: 'to_call' }),
  lead({ id: 4, status: 'statut-inconnu' }),
];
const idsBy = (moved: Moved = { id: 0, to: null }) =>
  Object.fromEntries(
    lanesOf(LIST, steps.value, moved).map(({ step, leads }) => [step.key, leads.map((l) => l.id)]),
  );

describe('stage columns', () => {
  it('puts each client in their stage, in list order', () => {
    expect(idsBy()).toMatchObject({ new: [1, 3, 4], interested: [2], lost: [] });
  });

  it('puts the moved client at the top of the chosen stage without waiting for the server', () => {
    expect(idsBy({ id: 3, to: 'interested' })).toMatchObject({ new: [1, 4], interested: [3, 2] });
    // The server replied: its status decides, it stays on top
    expect(idsBy({ id: 3, to: null })).toMatchObject({ new: [3, 1, 4], interested: [2] });
  });
});
