import { describe, expect, it } from 'vitest';

import { quoted } from '../../../../sdk/ui';

import { knownAs } from './known';

const MINE = [{ id: 3 }, { id: 7 }, { id: 12 }];
const duplicate = (statusReason: string | null) =>
  knownAs({ status: 'duplicate', statusReason }, MINE);

describe('knownAs', () => {
  it('leads to the client we already have, recognised during the search or when keeping them', () => {
    expect(duplicate('Already in your clients (no. 12, same website (alma.fr))')).toEqual({
      text: 'Already one of our clients, with the same website',
      clientId: 12,
    });
    expect(duplicate('same phone number (+33472000000), client no. 7')).toEqual({
      text: 'Already one of our clients, with the same number',
      clientId: 7,
    });
  });

  it('doesn’t lead to someone else’s client', () => {
    const known = { text: 'Already one of our clients, with the same email', clientId: null };
    expect(duplicate('same email (a@alma.fr)')).toEqual(known);
    expect(duplicate('Already in your clients (no. 40, same email (a@alma.fr))')).toEqual(known);
  });

  it('also reads the old texts, and a name in place of the reason', () => {
    const plain = { text: 'Already one of our clients', clientId: 3 };
    expect(duplicate('Already in your clients (no. 3)')).toEqual(plain);
    expect(duplicate('Already in your clients (no. 3, Château (Alma))')).toEqual(plain);
  });

  it('states the other reasons without a number', () => {
    expect(duplicate('Already rejected in another search (“Alma”)')?.text).toBe(
      'Already rejected in another search',
    );
    expect(duplicate('Same business as “Alma” in this search')?.text).toBe(
      `Same place as ${quoted('Alma')}`,
    );
    expect(duplicate(null)?.text).toBe('We already know them');
    expect(
      knownAs({ status: 'blocked', statusReason: 'Do not contact: domain alma.fr (stop)' }),
    ).toEqual({ text: 'We no longer contact them: website alma.fr (stop)', clientId: null });
  });

  it('stays silent for a place still to sort', () => {
    expect(knownAs({ status: 'pending', statusReason: null })).toBeNull();
  });
});
