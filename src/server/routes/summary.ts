import { Router } from 'express';

import { apiKey } from '../services/secrets/index.js';
import { LEAD_STATUSES, type AppSummary, type LeadStatus } from '../../shared/types.js';
import { statusCounts } from '../db/leads.js';
import { budgetSummary, monthlyUsage } from '../services/budget/index.js';
import { queue } from '../services/jobs/index.js';
import { db } from '../db/index.js';
import { sendingSettings } from '../services/outbox/settings.js';
import { requireAdmin } from '../services/accounts/access.js';
import { salesScope } from '../services/accounts/context.js';
import { FREE_ROLE } from '../../shared/statuses.js';
import { roleOf } from '../db/statuses.js';

export const summaryRouter = Router();

/** Compteurs de l'envoi automatique pour la barre latérale ; ceux de ses prospects pour un commercial */
function outboxCounts(scope: number | null): AppSummary['outbox'] {
  const mine = scope === null ? '' : ' AND leads.assigned_user_id = ?';
  /** `scoped` : la requête contient `mine` et reçoit le compte en paramètre */
  const count = (sql: string, scoped = true) =>
    (
      db()
        .prepare(sql)
        .get(...(scoped && scope !== null ? [scope] : [])) as { n: number }
    ).n;
  const settings = sendingSettings();
  return {
    pending: count(
      `SELECT COUNT(*) AS n FROM outgoing_emails JOIN live_leads AS leads ON leads.id = outgoing_emails.lead_id
       WHERE outgoing_emails.status = 'pending_approval'${mine}`,
    ),
    replies: count(
      `SELECT COUNT(*) AS n FROM live_leads AS leads WHERE reply_at IS NOT NULL${mine}`,
    ),
    dryRun: settings.dryRun,
    paused: settings.paused,
    mailboxes: count('SELECT COUNT(*) AS n FROM mailboxes', false),
  };
}

summaryRouter.get('/', (_req, res) => {
  const scope = salesScope();
  const counts = statusCounts(scope ?? undefined);
  const summary: AppSummary = {
    budget: budgetSummary(),
    // Nombre par comportement (un statut de l'admin compte pour celui qu'il imite)
    counts: Object.entries(counts).reduce(
      (byRole, [key, n]) => {
        const role = roleOf(key);
        if (role !== FREE_ROLE) byRole[role] += n;
        return byRole;
      },
      Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])) as Record<LeadStatus, number>,
    ),
    total: Object.values(counts).reduce((sum, n) => sum + n, 0),
    jobs: { running: queue.running, queued: queue.queued },
    claudeConfigured: Boolean(apiKey('ANTHROPIC_API_KEY')),
    outbox: outboxCounts(scope),
  };
  res.json(summary);
});

/** Dépenses Claude des derniers mois (page « Données et budget ») */
summaryRouter.get('/usage', requireAdmin, (_req, res) => {
  res.json(monthlyUsage());
});
