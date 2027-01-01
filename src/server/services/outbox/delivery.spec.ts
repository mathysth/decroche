import { expect, it } from 'vitest';

import { deliveryUnknown } from './delivery.js';

const failure = (fields: object) => Object.assign(new Error('failure'), fields);

it.each([
  ['credentials refused', { code: 'EAUTH', command: 'AUTH PLAIN', responseCode: 535 }],
  ['message refused', { code: 'EMESSAGE', command: 'DATA', responseCode: 550 }],
  ['recipient refused', { code: 'EENVELOPE', command: 'RCPT TO' }],
  ['connection refused', { code: 'ESOCKET', command: 'CONN', syscall: 'connect' }],
  ['name not found', { code: 'EDNS', command: 'CONN' }],
  ['serveur muet', { code: 'ETIMEDOUT', command: 'CONN', timeoutType: 'GREETING_TIMEOUT' }],
])('knows that nothing went out: %s', (_, fields) => {
  expect(deliveryUnknown(failure(fields))).toBe(false);
});

it.each([
  ['cut off during the message', { code: 'ESOCKET', command: 'CONN', syscall: 'read' }],
  [
    'timeout after the message',
    { code: 'ETIMEDOUT', command: 'CONN', timeoutType: 'SOCKET_TIMEOUT' },
  ],
  ['connection closed', { code: 'ECONNECTION', command: 'CONN' }],
  ['unreadable reply to the message', { code: 'EPROTOCOL', command: 'DATA' }],
  ['unknown error', {}],
])('doesn’t know whether it went out: %s', (_, fields) => {
  expect(deliveryUnknown(failure(fields))).toBe(true);
});
