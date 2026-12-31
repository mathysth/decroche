/** Entreprise d'un concurrent */
import {
  certainCompany,
  type CompanyCandidate,
  type CompanyTarget,
  findCompany,
  hostOf,
} from '../../../sdk/server.js';
import { getCompetitorRow, saveCompany } from './store.js';

function targetOf(competitor: { name: string; website: string | null }): CompanyTarget {
  // Le nom du site compte aussi : l'entreprise de « Desk » peut s'appeler « Desk Community »
  const domain = hostOf(competitor.website)?.split('.').slice(0, -1).join('');
  return { names: [competitor.name, ...(domain ? [domain] : [])], website: competitor.website };
}

/** Relie l'entreprise trouvée sur son site ; sans certitude, renvoie celles à proposer */
export async function findCompetitorCompany(id: number): Promise<CompanyCandidate[]> {
  const { company, candidates } = await findCompany(targetOf(getCompetitorRow(id)));
  if (company) saveCompany(id, company);
  return candidates;
}

/** Après la lecture du site par l'IA : relie l'entreprise si elle est certaine, sans rien demander */
export async function linkCertainCompany(id: number): Promise<void> {
  const competitor = getCompetitorRow(id);
  if (competitor.company_json || !competitor.website) return;
  const company = await certainCompany(targetOf(competitor));
  if (!company) return;
  // Choisie à la main ou site changé entre-temps : on n'y touche pas
  const now = getCompetitorRow(id);
  if (!now.company_json && now.website === competitor.website) saveCompany(id, company);
}
