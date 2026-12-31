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

/** En-tête exigé sur les requêtes qui modifient : une page web tierce ne peut pas l'ajouter sans pré-vérification CORS */
export const CSRF_HEADER = 'x-decroche';

/**
 * Un relais devant l'application (Caddy, nginx) les laisse passer tels quels : la page des modules a les siens. HSTS lui
 * revient, puisqu'il porte le HTTPS.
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

/** Une modification en cours (rédaction, plan de recherche, envoi de test…) empêche de restaurer une sauvegarde */
function trackChanges(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.path !== '/data/restore')
    res.once('close', beginActivity('une action dans l’outil'));
  next();
}

/** Hôte de la requête dans la liste (localhost…) : bloque le DNS rebinding */
function hostGuard(req: Request, res: Response, next: NextFunction): void {
  const host = (req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
  if (!config.allowedHosts.includes(host)) {
    res
      .status(403)
      .json({ message: `Hôte refusé : ${host}. Ajoute-le à ALLOWED_HOSTS si besoin.` });
    return;
  }
  next();
}

/**
 * Protection CSRF des requêtes qui modifient, en plus du cookie SameSite=Lax :
 *
 * - en-tête X-Decroche exigé : une page tierce ne peut pas l'ajouter sans pré-vérification CORS, que le serveur
 *   n'accorde jamais (pas d'en-têtes Access-Control-*) ; un formulaire HTML ne peut pas l'envoyer ;
 * - en-tête Origin, quand le navigateur l'envoie, dans ALLOWED_HOSTS (deuxième barrière si une faille laissait passer
 *   l'en-tête personnalisé).
 */
function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD') {
    next();
    return;
  }
  if (req.get(CSRF_HEADER) !== '1') {
    res.status(403).json({ message: 'Requête refusée (en-tête X-Decroche manquant)' });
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
      res.status(403).json({ message: 'Requête refusée (origine inconnue)' });
      return;
    }
  }
  next();
}

/**
 * Session : le compte du cookie, s'il est valable, est porté par la requête (services/accounts/context).
 * Prolongée au plus une fois par heure ; le cookie est alors renvoyé avec la nouvelle durée.
 */
function sessionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const token = sessionToken(req);
  const session = token ? sessionUser(sessionTokenHash(token)) : null;
  if (!session || !token) {
    next();
    return;
  }
  if (session.touched) setSessionCookie(res, token);
  runAsUser(session.user, next);
}

/** Le compte est lu dans le contexte posé par sessionMiddleware */
function requireSession(_req: Request, _res: Response, next: NextFunction): void {
  if (!currentUserOrNull()) throw new UnauthorizedError();
  next();
}

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(hostGuard);
  // Image des e-mails envoyés, chargée par la messagerie du client : ni compte, ni en-tête à elle
  app.get('/i/:token.gif', pixel);
  app.use(sessionMiddleware);

  // Toute l'API passe par un compte, sauf la connexion. L'interface elle-même (fichiers construits) est
  // servie sans session : elle n'affiche que la page de connexion tant que /api/auth/me répond 401.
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
  // Place des onglets et des blocs, la même pour toute l'équipe
  api.use('/layout', layoutRouter);
  // Vues enregistrées de la page Prospects, propres à chaque compte
  api.use('/views', viewsRouter);
  // Statuts gérés par l'admin (lecture pour tous)
  api.use('/statuses', statusesRouter);
  api.use('/tags', tagsRouter);
  api.use('/products', productsRouter);
  // Ventes (un commercial : celles de ses prospects) ; paiements et devis réservés à l'admin
  api.use('/sales', salesRouter);
  // Modules, et ce qu'ils ajoutent à chaque client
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
    res.status(404).json({ message: 'Route inconnue' });
  });
  app.use('/api', api);

  // Production : l'interface construite (vite build → dist/ui)
  const uiDir = join(PACKAGE_ROOT, 'dist', 'ui');
  if (existsSync(uiDir)) {
    // La page où tourne un module écrit dans l'application : ses propres règles, plus serrées, et rien d'autre ne l'ouvre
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
        // Cette page n'a pas d'origine à elle : sans cet en-tête, le navigateur lui refuserait nos scripts et la police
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
