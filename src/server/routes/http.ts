import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';

import { DoNotContactError } from '../db/dnc.js';
import { sqliteError } from '../db/functions.js';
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

/** No valid session: the interface shows the sign-in page */
export class UnauthorizedError extends Error {
  constructor(message = 'Log in to continue.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

/** Action reserved for administrators */
export class ForbiddenError extends Error {
  constructor(message = 'Administrators only.') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

/** Too many failed attempts (sign-in, current password): retry after `retryAfter` seconds */
export class TooManyAttemptsError extends Error {
  constructor(readonly retryAfter: number) {
    super('Too many attempts. Try again in a few minutes.');
    this.name = 'TooManyAttemptsError';
  }
}

export function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
      .join('; ');
    throw new BadRequestError(`Invalid data — ${details}`);
  }
  return parsed.data as z.infer<S>;
}

export function idParam(req: Request): number {
  return parseId(req.params.id);
}

/** Identifier in an address: digits only (“1.0”, “0x1” and “+1” are refused) */
export function parseId(value: unknown): number {
  if (typeof value !== 'string' || !/^[1-9]\d{0,14}$/.test(value))
    throw new BadRequestError('Invalid ID');
  return Number(value);
}

/** Unreadable or oversized body, refused by Express before the route: 4xx status carried by the error */
function requestErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('status' in error) || !('expose' in error))
    return null;
  const { status, expose } = error as { status: unknown; expose: unknown };
  return expose === true && typeof status === 'number' && status >= 400 && status < 500
    ? status
    : null;
}

/** Known errors → HTTP status and French message; others → 500 without detail (it stays in the console) */
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  // Express recognizes an error handler by its four parameters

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
      .json({ message: requestStatus === 413 ? 'File too large' : 'Unreadable request' });
    return;
  }
  // A failed query carries its values (password hash, key…): they stay out of the log
  console.error(sqliteError(error));
  res.status(500).json({ message: 'Internal server error. Try again.' });
}
