/** Prospect tags: free-form, shared by all accounts, several per prospect */
export interface LeadTag {
  id: number;
  label: string;
  color: string;
  background: string;
  /** Number of prospects that have it (within the account's scope) */
  count: number;
}
