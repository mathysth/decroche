/** Reliability of Overture places: a score from 0 to 1 on the server side, three choices on screen */
import { tr } from '../../../../../sdk/ui';

export const LEVELS = [
  { value: 0, label: tr('All'), hint: tr('Some are closed or in the wrong place') },
  {
    value: 0.5,
    label: tr('Most of them'),
    hint: tr('Without the least certain ones. Recommended.'),
  },
  { value: 0.8, label: tr('The most certain'), hint: tr('Fewer places, almost all of them real') },
];

/** A score saved between two choices shows the closest one */
export const closestLevel = (note: number): number =>
  LEVELS.reduce((best, level) =>
    Math.abs(level.value - note) < Math.abs(best.value - note) ? level : best,
  ).value;
