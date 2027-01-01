/** A trade you are looking for, described by you: its words, and what the free databases call it */
export interface BusinessTypeInput {
  /** “Garage” */
  label: string;
  /** “Garages” */
  plural: string;
  /** Searched in names where nothing more precise is written below */
  words: string[];
  /** “shop=car_repair” */
  osm: string[];
  /** « 45.20A » */
  naf: string[];
  /** “automotive_repair” */
  overture: string[];
  /** “car_repair” */
  google: string | null;
}
export interface BusinessType extends BusinessTypeInput {
  /** Kept with each client: it no longer changes, even if renamed */
  id: string;
}
