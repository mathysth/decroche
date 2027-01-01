/**
 * Lead collection as a background task: reading the site, record extraction by Claude, SIRET check. The state and step
 * of each lead are in the database (job_state, job_step, job_error), the interface queries them.
 */
import { inArray } from 'drizzle-orm';

import { errorText } from '../../db/functions.js';
import { getLeadRow, getPages, leadCollection, replacePages, updateLead } from '../../db/leads.js';
import { db } from '../../db/index.js';
import { liveLeads } from '../../db/schema/index.js';
import { collectSite } from '../scraper/index.js';
import { extractRecord } from '../extractor/index.js';
import { linkLeadCompany } from '../leads/company.js';
import { checkSiret } from '../siret/index.js';
import { normalizeUrl } from '../../../shared/normalize.js';
import { TaskQueue } from './queue.js';

export type JobKind = 'collect' | 'extract';

export const queue = new TaskQueue(2, (key, error) => {
  const id = Number(key.split(':')[1]);
  if (Number.isFinite(id)) {
    try {
      updateLead(id, { job_state: 'error', job_step: null, job_error: errorText(error) });
    } catch {
      // lead deleted in the meantime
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
    if (!website) throw new Error('No website to read: add it or fill in the profile by hand.');
    const result = await collectSite(website, step);
    replacePages(leadId, result.pages);
    updateLead(leadId, { collection_json: JSON.stringify(result.summary) });
    pages = result.pages;
    collection = result.summary;
    jsonLd = result.jsonLd;
    if (pages.every((page) => page.text.trim().length < 50)) {
      throw new Error(
        'The website has almost no readable text (JavaScript or protected site): fill in the profile by hand.',
      );
    }
  } else {
    pages = getPages(leadId);
  }

  step('Extracting the profile with Claude');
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
    step('Checking the SIRET');
    const check = await checkSiret(record.siret, record);
    updateLead(leadId, { siret_check_json: JSON.stringify(check) });
  }
  step('Looking for its company');
  // Public register: its failure does not hinder reading the site
  await linkLeadCompany(leadId).catch((error: unknown) => console.error('Client’s company', error));
  updateLead(leadId, { job_state: 'done', job_step: null, job_error: null });
}

export function enqueueJob(leadId: number, kind: JobKind): boolean {
  const key = `lead:${leadId}`;
  if (queue.has(key)) return false;
  updateLead(leadId, {
    job_state: 'queued',
    job_step: kind === 'collect' ? 'Waiting to be read' : 'Waiting for extraction',
    job_error: null,
  });
  return queue.push(key, () => runJob(leadId, kind));
}

/** On startup: restarts collections interrupted by a server stop */
export function resumeInterruptedJobs(): void {
  const rows = db()
    .select({ id: liveLeads.id })
    .from(liveLeads)
    .where(inArray(liveLeads.job_state, ['queued', 'running']))
    .all();
  for (const row of rows) enqueueJob(row.id, 'collect');
}
