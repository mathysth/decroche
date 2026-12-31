import { describe, expect, it } from 'vitest';

import { quoted } from '../../../../sdk/ui';

import { knownAs } from './known';

const MINE = [{ id: 3 }, { id: 7 }, { id: 12 }];
const duplicate = (statusReason: string | null) =>
  knownAs({ status: 'duplicate', statusReason }, MINE);

describe('knownAs', () => {
  it('mène au client qu’on a déjà, reconnu pendant la recherche ou en le gardant', () => {
    expect(duplicate('Déjà dans tes clients (n° 12, même site (alma.fr))')).toEqual({
      text: 'On l’a déjà parmi nos clients, avec le même site',
      clientId: 12,
    });
    expect(duplicate('même téléphone (+33472000000), prospect n° 7')).toEqual({
      text: 'On l’a déjà parmi nos clients, avec le même numéro',
      clientId: 7,
    });
  });

  it('ne mène pas au client de quelqu’un d’autre', () => {
    const known = { text: 'On l’a déjà parmi nos clients, avec le même e-mail', clientId: null };
    expect(duplicate('même e-mail (a@alma.fr)')).toEqual(known);
    expect(duplicate('Déjà dans tes clients (n° 40, même e-mail (a@alma.fr))')).toEqual(known);
  });

  it('lit aussi les anciens textes, et un nom à la place de la raison', () => {
    const plain = { text: 'On l’a déjà parmi nos clients', clientId: 3 };
    expect(duplicate('Déjà dans les prospects (n° 3)')).toEqual(plain);
    expect(duplicate('Déjà dans tes clients (n° 3, Château (Alma))')).toEqual(plain);
  });

  it('dit les autres raisons sans numéro', () => {
    expect(duplicate('Déjà écarté dans une autre recherche (« Alma »)')?.text).toBe(
      'On l’a déjà écarté dans une autre recherche',
    );
    expect(duplicate('Même établissement que « Alma » dans cette recherche')?.text).toBe(
      `C’est le même lieu que ${quoted('Alma')}`,
    );
    expect(duplicate(null)?.text).toBe('On le connaît déjà');
    expect(
      knownAs({ status: 'blocked', statusReason: 'Ne plus contacter : domaine alma.fr (stop)' }),
    ).toEqual({ text: 'On ne le contacte plus : site alma.fr (stop)', clientId: null });
  });

  it('se tait pour un lieu à trier', () => {
    expect(knownAs({ status: 'pending', statusReason: null })).toBeNull();
  });
});
