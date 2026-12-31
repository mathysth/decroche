import { expect, it } from 'vitest';

import { keepSeenSignals } from './signals.js';

it('keeps only signals whose page was really seen', () => {
  const seen = ['https://fr.trustpilot.com/review/joy.io'];
  expect(
    keepSeenSignals(
      [
        { fact: ' Note de 4,5 ', url: 'https://fr.trustpilot.com/review/joy.io' },
        { fact: 'Inventé', url: 'https://example.com/avis' },
        { fact: '', url: 'https://fr.trustpilot.com/review/joy.io' },
        { fact: 'Lien piégé', url: 'javascript:alert(1)' },
      ],
      seen,
    ),
  ).toEqual([{ fact: 'Note de 4,5', url: 'https://fr.trustpilot.com/review/joy.io' }]);
});
