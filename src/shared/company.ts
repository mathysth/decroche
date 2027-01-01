/** Company of a competitor or a lead: register and published accounts */

/** Filed annual accounts, in euros; null: confidential or missing */
export interface CompanyAccounts {
  /** End of the financial year, YYYY-MM-DD */
  closedOn: string;
  revenue: number | null;
  netIncome: number | null;
}

export interface CompanyInfo {
  siren: string;
  /** SIRET of the head office */
  siret: string | null;
  name: string;
  legalForm: string | null;
  createdOn: string | null;
  closed: boolean;
  address: string | null;
  headcount: string | null;
  headcountYear: string | null;
  openSites: number | null;
  /** Most recent first */
  accounts: CompanyAccounts[];
  fetchedAt: string;
}

/** Company suggested when we're not sure */
export interface CompanyCandidate {
  siren: string;
  name: string;
  city: string | null;
  createdOn: string | null;
  headcount: string | null;
  closed: boolean;
  /** Its SIREN is written on its website */
  onSite: boolean;
}

/** Record (competitor or lead) after the search. `candidates` empty with a company: found and linked */
export interface CompanySearch<T> {
  detail: T;
  candidates: CompanyCandidate[];
}
