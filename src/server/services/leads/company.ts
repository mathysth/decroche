/** A lead's company: its SIRET, otherwise its legal notice, otherwise to be chosen among namesakes */
import type { CompanyCandidate, CompanyInfo } from '../../../shared/company.js';
import { getLeadRow, leadCompany, leadRecord, updateLead } from '../../db/leads.js';
import { siteKey } from '../../../shared/normalize.js';
import { certainCompany, findCompany, readCompany, type CompanyTarget } from '../company/index.js';

export function saveLeadCompany(id: number, company: CompanyInfo | null): void {
  updateLead(id, { company_json: company && JSON.stringify(company) });
}

function targetOf(id: number): CompanyTarget {
  const row = getLeadRow(id);
  const record = leadRecord(row);
  const names = [record?.legalName, row.name ?? record?.name].filter((name) => !!name);
  return {
    names: [...new Set(names as string[])],
    // Page on a shared host (facebook.com/…): the legal notice is the host's
    website: siteKey(row.website)?.includes('/') ? null : row.website,
    city: row.city ?? record?.city ?? null,
  };
}

const companyOfSiret = async (id: number): Promise<CompanyInfo | null> => {
  const siret = leadRecord(getLeadRow(id))?.siret;
  return siret ? readCompany(siret.slice(0, 9)) : null;
};

/** Links the company if it is certain; otherwise returns those to suggest */
export async function findLeadCompany(id: number): Promise<CompanyCandidate[]> {
  const current = leadCompany(getLeadRow(id));
  const known = await companyOfSiret(id);
  // Already linked to the one from its SIRET: rerunning the search is for choosing another
  const { company, candidates } =
    known && known.siren !== current?.siren
      ? { company: known, candidates: [] }
      : await findCompany(targetOf(id));
  if (company) saveLeadCompany(id, company);
  return candidates;
}

/** After reading its site: links the company if it is certain, without replacing the one already linked */
export async function linkLeadCompany(id: number): Promise<void> {
  if (getLeadRow(id).company_json) return;
  const company = (await companyOfSiret(id)) ?? (await certainCompany(targetOf(id)));
  if (company && !getLeadRow(id).company_json) saveLeadCompany(id, company);
}
