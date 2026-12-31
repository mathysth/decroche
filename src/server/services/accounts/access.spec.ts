/** L'accès est vérifié sur l'identifiant décodé, quelle que soit la façon d'écrire l'adresse */
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import express, { Router } from 'express';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-access-'));
});

import type { CurrentUser } from '../../../shared/accounts.js';
import { insertLead } from '../../db/leads.js';
import { errorHandler, idParam } from '../../routes/http.js';
import { leadParamGuard } from './access.js';
import { runAsUser } from './context.js';

const sales: CurrentUser = { id: 99, name: 'Com', email: 'com@example.com', role: 'sales' };
const router = Router();
router.param('id', leadParamGuard);
router.get('/:id', (req, res) => {
  res.json({ id: idParam(req) });
});
const app = express();
app.use((_req, _res, next) => runAsUser(sales, next));
app.use('/leads', router);
app.use(errorHandler);

const server = app.listen(0, '127.0.0.1');
let base = '';
beforeAll(async () => {
  if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/leads`;
  insertLead({
    name: 'Studio',
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'manual',
  });
});
afterAll(() => server.close());

it.each([
  ['1', 404],
  ['%31', 404],
  ['1.0', 400],
  ['0x1', 400],
  ['+1', 400],
  ['1e0', 400],
])('refuses another account’s lead written as %s', async (id, status) => {
  expect((await fetch(`${base}/${id}`)).status).toBe(status);
});
