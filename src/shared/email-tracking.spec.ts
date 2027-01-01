import { describe, expect, it } from 'vitest';

import { isAutomaticLoad, languageOf, needsStopLine } from './email-tracking.js';

const MINUTE = 60_000;

describe('ouvertures', () => {
  it('counts a real mail client, and Gmail going through its server on opening', () => {
    const gmail =
      'Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)';
    expect(isAutomaticLoad(gmail, MINUTE)).toBe(false);
    expect(isAutomaticLoad('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15', MINUTE)).toBe(false);
  });

  it('recognises Apple Mail, spam filters and instant loads', () => {
    expect(isAutomaticLoad('Mozilla/5.0', MINUTE)).toBe(true);
    expect(isAutomaticLoad('', MINUTE)).toBe(true);
    expect(isAutomaticLoad('python-requests/2.31', MINUTE)).toBe(true);
    expect(isAutomaticLoad('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15', 2_000)).toBe(true);
  });
});

it('offers “stop” as long as they haven’t replied', () => {
  expect(needsStopLine([{ kind: 'message_sent' }])).toBe(true);
  expect(needsStopLine([{ kind: 'message_sent' }, { kind: 'email_reply' }])).toBe(false);
});

it('recognises the language of the text', () => {
  expect(languageOf('Bonjour Anne, je vous écris pour le site.', 'en')).toBe('fr');
  expect(languageOf('Hi Anne, I made the website for you.', 'fr')).toBe('en');
  expect(languageOf('', 'fr')).toBe('fr');
});
