/** Entreprise d'un concurrent ou d'un prospect : registre et comptes publiés */

/** Comptes annuels déposés, en euros ; null : confidentiel ou absent */
export interface CompanyAccounts {
  /** Clôture de l'exercice, AAAA-MM-JJ */
  closedOn: string;
  revenue: number | null;
  netIncome: number | null;
}

export interface CompanyInfo {
  siren: string;
  /** SIRET du siège */
  siret: string | null;
  name: string;
  legalForm: string | null;
  createdOn: string | null;
  closed: boolean;
  address: string | null;
  headcount: string | null;
  headcountYear: string | null;
  openSites: number | null;
  /** Le plus récent d'abord */
  accounts: CompanyAccounts[];
  fetchedAt: string;
}

/** Entreprise proposée quand on n'est pas sûr */
export interface CompanyCandidate {
  siren: string;
  name: string;
  city: string | null;
  createdOn: string | null;
  headcount: string | null;
  closed: boolean;
  /** Son SIREN est écrit sur son site */
  onSite: boolean;
}

/** Fiche (concurrent ou prospect) après la recherche. `candidates` vide avec une entreprise : trouvée et reliée */
export interface CompanySearch<T> {
  detail: T;
  candidates: CompanyCandidate[];
}
