import { existsSync } from 'node:fs';
import { join } from 'node:path';

import express, { type NextFunction, type Request, type Response } from 'express';

import { config, PACKAGE_ROOT } from './config.js';
import { MODULE_FRAME, moduleFramePolicy } from './module-frame.js';
import { sessionTokenHash } from './auth.js';
import { beginActivity } from './lib/activity.js';
import { accountsRouter } from './routes/accounts.js';
import { authRouter, publicAuthRouter, sessionToken, setSessionCookie } from './routes/auth.js';
import { adminForWrites, requireAdmin } from './services/accounts/access.js';
import { currentUser as currentUserOrNull, runAsUser } from './services/accounts/context.js';
import { sessionUser } from './services/accounts/store.js';
import { LANGUAGE_HEADER, rememberLanguage } from './services/ai-instructions/language.js';
import { keysRouter } from './routes/keys.js';
import { layoutRouter } from './routes/layout.js';
import { aiInstructionsRouter } from './routes/ai-instructions.js';
import { dataRouter } from './routes/data.js';
import { dncRouter } from './routes/dnc.js';
import { moduleLeadsRouter, modulesRouter } from './modules/routes.js';
import { errorHandler, UnauthorizedError } from './routes/http.js';
import { importsRouter } from './routes/imports.js';
import { leadsRouter } from './routes/leads.js';
import { meetingsRouter } from './routes/meetings.js';
import { modelsRouter } from './routes/models.js';
import { pixel } from './routes/pixel.js';
import { outboxRouter } from './routes/outbox.js';
import { settingsRouter } from './routes/settings.js';
import { summaryRouter } from './routes/summary.js';
import { viewsRouter } from './routes/views.js';
import { statusesRouter } from './routes/statuses.js';
import { productsRouter } from './routes/products.js';
import { tagsRouter } from './routes/tags.js';
import { salesRouter } from './routes/sales.js';
import { auditRouter, trashRouter } from './routes/trash.js';

/** Header required on requests that modify: a third-party web page cannot add it without a CORS preflight */
export const CSRF_HEADER = 'x-decroche';

/**
 * A relay in front of the application (Caddy, nginx) passes them through as is: the modules page has its own. HSTS is
 * the relay's job, since it carries HTTPS.
 */
const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.set(SECURITY_HEADERS);
  next();
}

/** A change in progress (writing, search plan, test send…) prevents restoring a backup */
function trackChanges(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.path !== '/data/restore')
    res.once('close', beginActivity('an action in the tool'));
  next();
}

/** Request host is in the list (localhost…): blocks DNS rebinding */
function hostGuard(req: Request, res: Response, next: NextFunction): void {
  const host = (req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
  if (!config.allowedHosts.includes(host)) {
    res.status(403).json({ message: `Host refused: ${host}. Add it to ALLOWED_HOSTS if needed.` });
    return;
  }
  next();
}

/**
 * CSRF protection for requests that modify, on top of the SameSite=Lax cookie:
 *
 * - X-Decroche header required: a third-party page cannot add it without a CORS preflight, which the server
 *   never grants (no Access-Control-* headers); an HTML form cannot send it;
 * - Origin header, when the browser sends it, in ALLOWED_HOSTS (second barrier in case a flaw let
 *   the custom header through).
 */
function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD') {
    next();
    return;
  }
  if (req.get(CSRF_HEADER) !== '1') {
    res.status(403).json({ message: 'Request refused (X-Decroche header missing)' });
    return;
  }
  const origin = req.get('origin');
  if (origin !== undefined) {
    let host: string | null = null;
    try {
      host = new URL(origin).hostname.toLowerCase();
    } catch {
      host = null;
    }
    if (!host || !config.allowedHosts.includes(host)) {
      res.status(403).json({ message: 'Request refused (unknown origin)' });
      return;
    }
  }
  next();
}

/**
 * Session: the cookie's account, if valid, is carried by the request (services/accounts/context). Extended at most once
 * an hour; the cookie is then sent back with the new lifetime.
 */
function sessionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const token = sessionToken(req);
  const session = token ? sessionUser(sessionTokenHash(token)) : null;
  if (!session || !token) {
    next();
    return;
  }
  if (session.touched) setSessionCookie(res, token);
  if (session.user.role === 'admin') rememberLanguage(req.get(LANGUAGE_HEADER));
  runAsUser(session.user, next);
}

/** The account is read from the context set by sessionMiddleware */
function requireSession(_req: Request, _res: Response, next: NextFunction): void {
  if (!currentUserOrNull()) throw new UnauthorizedError();
  next();
}

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(hostGuard);
  // Image in sent emails, loaded by the client's mail app: no account, no header of its own
  app.get('/i/:token.gif', pixel);
  app.use(sessionMiddleware);

  // The whole API goes through an account, except sign-in. The interface itself (built files) is served without a
  // session: it only shows the sign-in page as long as /api/auth/me answers 401.
  const api = express.Router();
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(csrfGuard);
  api.use('/auth', express.json({ limit: '16kb' }), publicAuthRouter);
  api.use(requireSession);
  api.use(trackChanges);
  api.use('/data', requireAdmin, dataRouter);
  api.use(express.json({ limit: '15mb' }));
  api.use('/auth', authRouter);
  api.use('/accounts', accountsRouter);
  api.use('/summary', summaryRouter);
  // Position of tabs and blocks, the same for the whole team
  api.use('/layout', layoutRouter);
  // Saved views of the Prospects page, specific to each account
  api.use('/views', viewsRouter);
  // Statuses managed by the admin (readable by everyone)
  api.use('/statuses', statusesRouter);
  api.use('/tags', tagsRouter);
  api.use('/products', productsRouter);
  // Sales (a salesperson: those of their leads); payments and quotes reserved for the admin
  api.use('/sales', salesRouter);
  // Modules, and what they add to each client
  api.use('/modules', modulesRouter());
  api.use('/leads', moduleLeadsRouter(), meetingsRouter, leadsRouter);
  api.use('/trash', trashRouter);
  api.use('/audit', requireAdmin, auditRouter);
  api.use('/import', importsRouter);
  api.use('/dnc', requireAdmin, dncRouter);
  api.use('/settings', adminForWrites, settingsRouter);
  api.use('/keys', requireAdmin, keysRouter);
  api.use('/models/usage', requireAdmin);
  api.use('/models', adminForWrites, modelsRouter);
  api.use('/ai-instructions', requireAdmin, aiInstructionsRouter);
  api.use('/outbox', outboxRouter);
  api.use((_req, res) => {
    res.status(404).json({ message: 'Unknown route' });
  });
  app.use('/api', api);

  // Production: the built interface (vite build → dist/ui)
  const uiDir = join(PACKAGE_ROOT, 'dist', 'ui');
  if (existsSync(uiDir)) {
    // The page where a module written in the application runs: its own rules, stricter, and nothing else opens it
    app.get(MODULE_FRAME, (req, res) => {
      res.removeHeader('X-Frame-Options');
      res.set(
        'Content-Security-Policy',
        moduleFramePolicy(req.headers.host ?? '', 'web' in req.query),
      );
      res.set('Cache-Control', 'no-cache');
      res.sendFile('module-frame.html', { root: uiDir });
    });
    app.use(
      express.static(uiDir, {
        index: false,
        // This page has no origin of its own: without this header, the browser would refuse it our scripts and the font
        setHeaders: (res, path) => {
          if (/[\\/]assets[\\/]/.test(path)) res.setHeader('Access-Control-Allow-Origin', '*');
        },
      }),
    );
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile('index.html', { root: uiDir });
    });
  }

  app.use(errorHandler);
  return app;
}
