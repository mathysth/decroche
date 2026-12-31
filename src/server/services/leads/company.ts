/** Entreprise d'un prospect : son SIRET, sinon ses mentions légales, sinon à choisir parmi des homonymes */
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
    // Page chez un hébergeur partagé (facebook.com/…) : les mentions légales sont celles de l'hébergeur
    website: siteKey(row.website)?.includes('/') ? null : row.website,
    city: row.city ?? record?.city ?? null,
  };
}

const companyOfSiret = async (id: number): Promise<CompanyInfo | null> => {
  const siret = leadRecord(getLeadRow(id))?.siret;
  return siret ? readCompany(siret.slice(0, 9)) : null;
};

/** Relie l'entreprise si elle est certaine ; sinon renvoie celles à proposer */
export async function findLeadCompany(id: number): Promise<CompanyCandidate[]> {
  const current = leadCompany(getLeadRow(id));
  const known = await companyOfSiret(id);
  // Déjà reliée à celle de son SIRET : la recherche relancée sert à en choisir une autre
  const { company, candidates } =
    known && known.siren !== current?.siren
      ? { company: known, candidates: [] }
      : await findCompany(targetOf(id));
  if (company) saveLeadCompany(id, company);
  return candidates;
}

/** Après la lecture de son site : relie l'entreprise si elle est certaine, sans remplacer celle déjà reliée */
export async function linkLeadCompany(id: number): Promise<void> {
  if (getLeadRow(id).company_json) return;
  const company = (await companyOfSiret(id)) ?? (await certainCompany(targetOf(id)));
  if (company && !getLeadRow(id).company_json) saveLeadCompany(id, company);
}
