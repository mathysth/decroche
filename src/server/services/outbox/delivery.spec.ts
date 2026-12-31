import { expect, it } from 'vitest';

import { deliveryUnknown } from './delivery.js';

const failure = (fields: object) => Object.assign(new Error('échec'), fields);

it.each([
  ['identifiants refusés', { code: 'EAUTH', command: 'AUTH PLAIN', responseCode: 535 }],
  ['message refusé', { code: 'EMESSAGE', command: 'DATA', responseCode: 550 }],
  ['destinataire refusé', { code: 'EENVELOPE', command: 'RCPT TO' }],
  ['connexion refusée', { code: 'ESOCKET', command: 'CONN', syscall: 'connect' }],
  ['nom introuvable', { code: 'EDNS', command: 'CONN' }],
  ['serveur muet', { code: 'ETIMEDOUT', command: 'CONN', timeoutType: 'GREETING_TIMEOUT' }],
])('sait que rien n’est parti : %s', (_, fields) => {
  expect(deliveryUnknown(failure(fields))).toBe(false);
});

it.each([
  ['coupure pendant le message', { code: 'ESOCKET', command: 'CONN', syscall: 'read' }],
  ['délai après le message', { code: 'ETIMEDOUT', command: 'CONN', timeoutType: 'SOCKET_TIMEOUT' }],
  ['connexion fermée', { code: 'ECONNECTION', command: 'CONN' }],
  ['réponse illisible au message', { code: 'EPROTOCOL', command: 'DATA' }],
  ['erreur inconnue', {}],
])('ne sait pas si c’est parti : %s', (_, fields) => {
  expect(deliveryUnknown(failure(fields))).toBe(true);
});
