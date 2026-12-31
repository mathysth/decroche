/**
 * Collecte des prospects en tâche de fond : lecture du site, extraction de la fiche par Claude, vérification du SIRET.
 * L'état et l'étape de chaque prospect sont en base (job_state, job_step, job_error), l'interface les interroge.
 */
import { getLeadRow, getPages, leadCollection, replacePages, updateLead } from '../../db/leads.js';
import { db } from '../../db/index.js';
import { collectSite } from '../scraper/index.js';
import { extractRecord } from '../extractor/index.js';
import { linkLeadCompany } from '../leads/company.js';
import { checkSiret } from '../siret/index.js';
import { normalizeUrl } from '../../../shared/normalize.js';
import { TaskQueue } from './queue.js';

export type JobKind = 'collect' | 'extract';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const queue = new TaskQueue(2, (key, error) => {
  const id = Number(key.split(':')[1]);
  if (Number.isFinite(id)) {
    try {
      updateLead(id, { job_state: 'error', job_step: null, job_error: errorText(error) });
    } catch {
      // prospect supprimé entre-temps
    }
  }
});

async function runJob(leadId: number, kind: JobKind): Promise<void> {
  const step = (label: string) =>
    updateLead(leadId, { job_state: 'running', job_step: label, job_error: null });
  const lead = getLeadRow(leadId);

  let pages: { url: string; title: string | null; text: string }[];
  let collection = leadCollection(lead);
  let jsonLd: unknown[] = [];
  if (kind === 'collect' || !collection) {
    const website = normalizeUrl(lead.website);
    if (!website)
      throw new Error('Pas de site web à lire : ajoute-le ou remplis la fiche à la main.');
    const result = await collectSite(website, step);
    replacePages(leadId, result.pages);
    updateLead(leadId, { collection_json: JSON.stringify(result.summary) });
    pages = result.pages;
    collection = result.summary;
    jsonLd = result.jsonLd;
    if (pages.every((page) => page.text.trim().length < 50)) {
      throw new Error(
        'Le site ne contient presque pas de texte lisible (site en JavaScript ou protégé) : remplis la fiche à la main.',
      );
    }
  } else {
    pages = getPages(leadId);
  }

  step('Extraction de la fiche avec Claude');
  const { record } = await extractRecord({
    leadId,
    hints: {
      name: lead.name,
      website: lead.website,
      email: lead.email,
      phone: lead.phone,
      city: lead.city,
      notes: lead.notes,
    },
    pages,
    collection,
    jsonLd,
  });
  updateLead(leadId, {
    record_json: JSON.stringify(record),
    name: lead.name ?? record.name,
    city: lead.city ?? record.city,
  });
  if (record.siret) {
    step('Vérification du SIRET');
    const check = await checkSiret(record.siret, record);
    updateLead(leadId, { siret_check_json: JSON.stringify(check) });
  }
  step('Recherche de son entreprise');
  // Registre public : son échec ne gêne pas la lecture du site
  await linkLeadCompany(leadId).catch((error: unknown) =>
    console.error('Entreprise du prospect', error),
  );
  updateLead(leadId, { job_state: 'done', job_step: null, job_error: null });
}

export function enqueueJob(leadId: number, kind: JobKind): boolean {
  const key = `lead:${leadId}`;
  if (queue.has(key)) return false;
  updateLead(leadId, {
    job_state: 'queued',
    job_step: kind === 'collect' ? 'En attente de collecte' : "En attente d'extraction",
    job_error: null,
  });
  return queue.push(key, () => runJob(leadId, kind));
}

/** Au démarrage : relance les collectes interrompues par un arrêt du serveur */
export function resumeInterruptedJobs(): void {
  const rows = db()
    .prepare("SELECT id FROM live_leads AS leads WHERE job_state IN ('queued', 'running')")
    .all() as { id: number }[];
  for (const row of rows) enqueueJob(row.id, 'collect');
}
