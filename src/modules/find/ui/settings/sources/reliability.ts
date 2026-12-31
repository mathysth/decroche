/** Fiabilité des lieux d'Overture : une note de 0 à 1 côté serveur, trois choix à l'écran */
import { tr } from '../../../../../sdk/ui';

export const LEVELS = [
  { value: 0, label: tr('Tous'), hint: tr('Certains sont fermés ou mal placés') },
  { value: 0.5, label: tr('La plupart'), hint: tr('Sans les moins sûrs. Conseillé.') },
  { value: 0.8, label: tr('Les plus sûrs'), hint: tr('Moins de lieux, presque tous vrais') },
];

/** Une note enregistrée entre deux choix montre le plus proche */
export const closestLevel = (note: number): number =>
  LEVELS.reduce((best, level) =>
    Math.abs(level.value - note) < Math.abs(best.value - note) ? level : best,
  ).value;
