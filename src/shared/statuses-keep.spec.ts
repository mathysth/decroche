import { describe, expect, it } from 'vitest';

import { keepsStatus } from './statuses.js';

describe('keepsStatus', () => {
  it('garde le statut d’un prospect intéressé à rappeler ou sans réponse', () => {
    expect(keepsStatus('interesse', 'rappeler')).toBe(true);
    expect(keepsStatus('lien_envoye', 'pas_de_reponse')).toBe(true);
  });

  it('laisse changer les autres', () => {
    expect(keepsStatus('interesse', 'pas_interesse')).toBe(false);
    expect(keepsStatus('interesse', 'a_appeler')).toBe(false);
    expect(keepsStatus('a_appeler', 'rappeler')).toBe(false);
  });
});
