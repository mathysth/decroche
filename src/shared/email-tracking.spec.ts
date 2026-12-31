import { describe, expect, it } from 'vitest';

import { isAutomaticLoad, languageOf, needsStopLine } from './email-tracking.js';

const MINUTE = 60_000;

describe('ouvertures', () => {
  it('compte une vraie messagerie, et Gmail qui passe par son serveur à l’ouverture', () => {
    const gmail =
      'Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)';
    expect(isAutomaticLoad(gmail, MINUTE)).toBe(false);
    expect(isAutomaticLoad('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15', MINUTE)).toBe(false);
  });

  it('reconnaît Apple Mail, les antispams et les chargements immédiats', () => {
    expect(isAutomaticLoad('Mozilla/5.0', MINUTE)).toBe(true);
    expect(isAutomaticLoad('', MINUTE)).toBe(true);
    expect(isAutomaticLoad('python-requests/2.31', MINUTE)).toBe(true);
    expect(isAutomaticLoad('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15', 2_000)).toBe(true);
  });
});

it('propose « stop » tant qu’il n’a pas répondu', () => {
  expect(needsStopLine([{ kind: 'message_sent' }])).toBe(true);
  expect(needsStopLine([{ kind: 'message_sent' }, { kind: 'email_reply' }])).toBe(false);
});

it('reconnaît la langue du texte', () => {
  expect(languageOf('Bonjour Anne, je vous écris pour le site.')).toBe('fr');
  expect(languageOf('Hi Anne, I made the website for you.')).toBe('en');
  expect(languageOf('')).toBe('fr');
});
