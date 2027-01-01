/** Reliability of Overture places: a score from 0 to 1 on the server side, three choices on screen */
import { tr } from '../../../../../sdk/ui';

export const LEVELS = [
  { value: 0, label: tr('Tous'), hint: tr('Certains sont fermés ou mal placés') },
  { value: 0.5, label: tr('La plupart'), hint: tr('Sans les moins sûrs. Conseillé.') },
  { value: 0.8, label: tr('Les plus sûrs'), hint: tr('Moins de lieux, presque tous vrais') },
];

/** A score saved between two choices shows the closest one */
export const closestLevel = (note: number): number =>
  LEVELS.reduce((best, level) =>
    Math.abs(level.value - note) < Math.abs(best.value - note) ? level : best,
  ).value;
