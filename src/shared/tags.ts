/** Tags des prospects : libres, communs à tous les comptes, plusieurs par prospect */
export interface LeadTag {
  id: number;
  label: string;
  color: string;
  background: string;
  /** Nombre de prospects qui l'ont (dans le périmètre du compte) */
  count: number;
}
