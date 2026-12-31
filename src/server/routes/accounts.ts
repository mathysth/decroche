/**
 * Page « Comptes », réservée aux administrateurs :
 *
 * - GET   /api/accounts                 → AccountView[]
 * - POST  /api/accounts                 { name, email, role, password? } → AccountPasswordResult (mot de passe généré
 *                                       montré une seule fois si aucun n'est donné)
 * - PATCH /api/accounts/:id             { name?, role?, active? } (le dernier admin actif reste admin et actif)
 * - POST  /api/accounts/:id/password    { password? } → AccountPasswordResult ; ferme les sessions du compte
 *
 * GET /api/accounts/options (comptes pour « Assigné à ») est ouvert à tous les comptes connectés.
 */
import { Router } from 'express';
import { z } from 'zod';

import { USER_ROLES } from '../../shared/accounts.js';
import { MAX_PASSWORD_LENGTH } from '../auth.js';
import { createAccount, resetPassword, updateAccount } from '../services/accounts/index.js';
import { requireAdmin } from '../services/accounts/access.js';
import { accountOptions, accountView, listAccounts } from '../services/accounts/store.js';
import { idParam, parseBody } from './http.js';

export const accountsRouter = Router();

const Name = z.string().trim().min(1, 'Nom obligatoire').max(120);
const OptionalPassword = z
  .string()
  .max(MAX_PASSWORD_LENGTH)
  .nullable()
  .optional()
  .transform((value) => value || null);

accountsRouter.get('/options', (_req, res) => {
  res.json(accountOptions());
});

accountsRouter.use(requireAdmin);

accountsRouter.get('/', (_req, res) => {
  res.json(listAccounts());
});

accountsRouter.post('/', async (req, res) => {
  const body = parseBody(
    z.object({
      name: Name,
      email: z.string().trim().toLowerCase().email('Adresse invalide').max(254),
      role: z.enum(USER_ROLES),
      password: OptionalPassword,
    }),
    req.body,
  );
  res.status(201).json(await createAccount(body));
});

accountsRouter.patch('/:id', (req, res) => {
  const id = idParam(req);
  const body = parseBody(
    z.object({
      name: Name.optional(),
      role: z.enum(USER_ROLES).optional(),
      active: z.boolean().optional(),
    }),
    req.body,
  );
  updateAccount(id, body);
  res.json(accountView(id));
});

accountsRouter.post('/:id/password', async (req, res) => {
  const id = idParam(req);
  const body = parseBody(z.object({ password: OptionalPassword }), req.body ?? {});
  res.json(await resetPassword(id, body.password));
});
