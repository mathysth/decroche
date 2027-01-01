/** The twelve colors of statuses and tags, with a name: a color alone cannot be read aloud */
import { STATUS_PALETTE } from '../../../shared/statuses';
import { tr } from '../../../shared/i18n';

export interface Color {
  color: string;
  background: string;
}

const NAMES = [
  tr('Blue'),
  tr('Teal'),
  tr('Green'),
  tr('Dark green'),
  tr('Ochre'),
  tr('Orange'),
  tr('Red'),
  tr('Pink'),
  tr('Purple'),
  tr('Slate'),
  tr('Grey'),
  tr('Black'),
];
export const PALETTE = STATUS_PALETTE.map((color, index) => ({ ...color, name: NAMES[index]! }));

/** Dot color: white text on a solid fill is recognized by its background */
export const dotOf = ({ color, background }: Color): string =>
  color.toLowerCase() === '#ffffff' ? background : color;
export const sameColor = (a: Color, b: Color): boolean =>
  a.color === b.color && a.background === b.background;
