import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';

import { DoNotContactError } from '../db/dnc.js';
import { InvalidBackupError } from '../services/backup/index.js';
import { BudgetExceededError } from '../services/budget/index.js';
import { AppError, ConflictError, NotFoundError } from '../lib/errors.js';
import { OpenAiError } from '../services/ai/openai.js';
import { ClaudeError } from '../services/claude.js';
import { StateError } from '../lib/errors.js';
import { FetchError, UnsafeUrlError } from '../services/scraper/fetcher.js';
import { StatusError } from '../db/statuses.js';
import { EncryptionKeyError } from '../services/outbox/crypto.js';
import { EmailNotReadyError } from '../services/senders/compose.js';

export class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

/** Pas de session valable : l'interface affiche la page de connexion */
export class UnauthorizedError extends Error {
  constructor(message = 'Connecte-toi pour continuer.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

/** Action réservée aux administrateurs */
export class ForbiddenError extends Error {
  constructor(message = 'Réservé aux administrateurs.') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

/** Trop d'essais ratés (connexion, mot de passe actuel) : réessayer après `retryAfter` secondes */
export class TooManyAttemptsError extends Error {
  constructor(readonly retryAfter: number) {
    super('Trop d’essais. Réessaie dans quelques minutes.');
    this.name = 'TooManyAttemptsError';
  }
}

export function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'corps'} : ${issue.message}`)
      .join(' ; ');
    throw new BadRequestError(`Données invalides — ${details}`);
  }
  return parsed.data as z.infer<S>;
}

export function idParam(req: Request): number {
  return parseId(req.params.id);
}

/** Identifiant d'une adresse : des chiffres seulement (« 1.0 », « 0x1 » et « +1 » sont refusés) */
export function parseId(value: unknown): number {
  if (typeof value !== 'string' || !/^[1-9]\d{0,14}$/.test(value))
    throw new BadRequestError('Identifiant invalide');
  return Number(value);
}

/** Corps illisible ou trop lourd, refusé par Express avant la route : statut 4xx porté par l'erreur */
function requestErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('status' in error) || !('expose' in error))
    return null;
  const { status, expose } = error as { status: unknown; expose: unknown };
  return expose === true && typeof status === 'number' && status >= 400 && status < 500
    ? status
    : null;
}

/** Erreurs connues → statut HTTP et message français ; les autres → 500 sans détail (il reste dans la console) */
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  // Express reconnaît un gestionnaire d'erreurs à ses quatre paramètres

  _next: NextFunction,
): void {
  if (error instanceof TooManyAttemptsError) {
    res.setHeader('Retry-After', error.retryAfter);
    res.status(429).json({ message: error.message });
    return;
  }
  if (error instanceof AppError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  const known: [new (...args: never[]) => Error, number][] = [
    [BadRequestError, 400],
    [UnauthorizedError, 401],
    [ForbiddenError, 403],
    [InvalidBackupError, 400],
    [EmailNotReadyError, 400],
    [EncryptionKeyError, 409],
    [NotFoundError, 404],
    [ConflictError, 409],
    [StateError, 409],
    [StatusError, 409],
    [DoNotContactError, 409],
    [BudgetExceededError, 402],
    [ClaudeError, 502],
    [OpenAiError, 502],
    [UnsafeUrlError, 400],
    [FetchError, 502],
  ];
  for (const [type, status] of known) {
    if (error instanceof type) {
      res.status(status).json({ message: error.message });
      return;
    }
  }
  const requestStatus = requestErrorStatus(error);
  if (requestStatus !== null) {
    res
      .status(requestStatus)
      .json({ message: requestStatus === 413 ? 'Fichier trop lourd' : 'Requête illisible' });
    return;
  }
  console.error(error);
  res.status(500).json({ message: 'Erreur interne du serveur. Réessaie.' });
}
