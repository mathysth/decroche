/**
 * Mot « décroche » au trait, x-hauteur centrée sur 50. L'accent du é est un combiné : posé, il épouse le e et
 * dessine un téléphone ; levé, il penche comme un accent aigu. Tout le logo se déduit de ces tracés.
 */
export const STROKE = 25;
export const WIDTH = 880.57;
/** Milieu du é dans le mot */
export const E_AT = 181.5;
export const LETTERS = [
  'M98.5 50A43 43 0 1 1 12.5 50A43 43 0 1 1 98.5 50M98.5 -45V93',
  'M138.5 50H224.5A43 43 0 1 0 206.77 84.79',
  'M329.14 17.06A43 43 0 1 0 329.14 82.94',
  'M369.14 7V93M369.14 50A43 43 0 0 1 397.43 9.59',
  'M513.43 50A43 43 0 1 1 427.43 50A43 43 0 1 1 513.43 50',
  'M617.07 17.06A43 43 0 1 0 617.07 82.94',
  'M657.07 -45V93M657.07 50A43 43 0 0 1 743.07 50V93',
  'M782.07 50H868.07A43 43 0 1 0 850.35 84.79',
];
/** Le e seul, centré sur 0 */
export const LETTER_E = 'M-43 50H43A43 43 0 1 0 25.27 84.79';
export const HANDLE = 'M-36.38 -24.6A83 83 0 0 1 36.38 -24.6';
export const HANDLE_STROKE = 16;
export const CUP = { x: -15.5, y: -41, width: 31, height: 26, rx: 9 };
export const CUP_TURN = 26;
/** Décroché : le combiné se lève et penche comme un accent aigu */
export const LIFT = 'translate(9px, -16px) rotate(-21deg)';
/** La même position en attribut SVG, pour l'export */
export const LIFT_ATTR = 'translate(9 -16) rotate(-21 0 -20)';
