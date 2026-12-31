import { describe, expect, it } from 'vitest';

import { addStatus, keptBeside, removeStatus, type StatusRole } from './statuses.js';

const roleOf = (key: string) => key as StatusRole;

describe('plusieurs statuts sur un client', () => {
  it('garde « Pas intéressé » quand on ajoute « Contacté par e-mail », dans les deux sens', () => {
    const both = ['pas_interesse', 'lien_envoye'];
    expect(addStatus(['pas_interesse'], 'lien_envoye', roleOf)).toEqual(both);
    expect(addStatus(['lien_envoye'], 'pas_interesse', roleOf)).toEqual(both);
  });

  it('ne garde qu’un avis à la fois', () => {
    expect(addStatus(['interesse', 'lien_envoye'], 'pas_interesse', roleOf)).toEqual([
      'pas_interesse',
      'lien_envoye',
    ]);
  });

  it('efface « À appeler » dès qu’il s’est passé quelque chose, et repart de zéro quand on le recoche', () => {
    expect(addStatus(['a_appeler'], 'rappeler', roleOf)).toEqual(['rappeler']);
    expect(addStatus(['interesse', 'lien_envoye'], 'a_appeler', roleOf)).toEqual(['a_appeler']);
  });

  it('laisse toujours un statut quand on en décoche un', () => {
    expect(removeStatus(['pas_interesse', 'lien_envoye'], 'pas_interesse', 'a_appeler')).toEqual([
      'lien_envoye',
    ]);
    expect(removeStatus(['rappeler'], 'rappeler', 'a_appeler')).toEqual(['a_appeler']);
  });

  it('garde l’e-mail après un appel, mais pas l’avis sur lequel on revient', () => {
    expect(keptBeside(['lien_envoye'], 'pas_interesse', roleOf)).toEqual(['lien_envoye']);
    expect(keptBeside(['interesse', 'rappeler'], 'lien_envoye', roleOf)).toEqual(['rappeler']);
    expect(keptBeside(['interesse', 'lien_envoye'], 'a_appeler', roleOf)).toEqual([]);
  });
});
