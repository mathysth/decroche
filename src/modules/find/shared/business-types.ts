/** Un métier que tu cherches, décrit par toi : ses mots, et comment les bases gratuites l'appellent */
export interface BusinessTypeInput {
  /** « Garage » */
  label: string;
  /** « Garages » */
  plural: string;
  /** Cherchés dans les noms là où rien de plus précis n'est écrit plus bas */
  words: string[];
  /** « shop=car_repair » */
  osm: string[];
  /** « 45.20A » */
  naf: string[];
  /** « automotive_repair » */
  overture: string[];
  /** « car_repair » */
  google: string | null;
}
export interface BusinessType extends BusinessTypeInput {
  /** Gardé avec chaque client : il ne change plus, même renommé */
  id: string;
}
