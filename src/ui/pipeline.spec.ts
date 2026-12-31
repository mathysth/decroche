import { describe, expect, it } from 'vitest';

import { at } from './lead-fixture';
import { moveTo, stepOf, stepOfStatuses, steps } from './pipeline';

const step = (key: string) => steps.value.find((item) => item.key === key)!;

describe('étapes d’un client', () => {
  it('range chaque statut dans une étape', () => {
    expect(stepOf('a_appeler').key).toBe('new');
    expect(stepOf('pas_de_reponse').key).toBe('contacted');
    expect(stepOf('rappeler').key).toBe('contacted');
    expect(stepOf('ne_plus_contacter').lost).toBe(true);
    expect(stepOf('lien_envoye').key).toBe('contacted');
    expect(stepOfStatuses(['pas_de_reponse', 'rappeler', 'lien_envoye'])?.key).toBe('contacted');
    expect(stepOfStatuses(['rappeler'])).toBeNull();
  });

  it('demande l’issue de l’appel pour un premier contact', () => {
    expect(moveTo({ status: 'a_appeler', nextActionAt: null }, step('contacted'))).toEqual({
      log: true,
    });
  });

  it('garde le rappel quand un client revient à « Contacté »', () => {
    expect(moveTo({ status: 'interesse', nextActionAt: at(25) }, step('contacted'))).toEqual({
      log: false,
      status: 'rappeler',
      exact: true,
    });
    expect(moveTo({ status: 'interesse', nextActionAt: null }, step('lost'))).toMatchObject({
      status: 'pas_interesse',
    });
  });
});
