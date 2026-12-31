/** Les mesures d'un graphique : graduations rondes, libellés qui tiennent, tracés. Fonctions pures. */

/** Deux à cinq graduations rondes qui contiennent toutes les valeurs, et toujours zéro */
export function niceTicks(low: number, high: number, wanted = 4): number[] {
  const min = Math.min(0, low);
  const max = Math.max(0, high);
  if (min === max) return [0, 1];
  const rough = (max - min) / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => unit >= rough)!;
  const first = Math.floor(min / step + 1e-9);
  const last = Math.ceil(max / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, at) =>
    Number(((first + at) * step).toPrecision(12)),
  );
}

/** Une étiquette sur combien, pour qu'elles ne se touchent pas */
export const labelStep = (count: number, width: number, widest: number): number =>
  Math.max(1, Math.ceil((count * (widest + 14)) / Math.max(width, 1)));

/** Une barre : le bout qui porte la valeur est arrondi, la base est droite */
export function barPath(
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
  end: 'top' | 'bottom' | 'left' | 'right' | null,
): string {
  const r = end ? Math.min(4, width / 2, height / 2) : 0;
  const [right, bottom] = [x + width, y + height];
  const tl = end === 'top' || end === 'left' ? r : 0;
  const tr = end === 'top' || end === 'right' ? r : 0;
  const br = end === 'bottom' || end === 'right' ? r : 0;
  const bl = end === 'bottom' || end === 'left' ? r : 0;
  return `M${x + tl},${y}H${right - tr}a${tr},${tr} 0 0 1 ${tr},${tr}V${bottom - br}a${br},${br} 0 0 1 ${-br},${br}H${x + bl}a${bl},${bl} 0 0 1 ${-bl},${-bl}V${y + tl}a${tl},${tl} 0 0 1 ${tl},${-tl}Z`;
}

/** Des morceaux de ligne : une valeur absente coupe, elle ne vaut pas zéro */
export function linePaths(points: readonly ({ x: number; y: number } | null)[]): string[] {
  const paths: string[] = [];
  let current = '';
  for (const point of [...points, null]) {
    if (point) current += `${current ? 'L' : 'M'}${point.x},${point.y}`;
    else if (current) {
      paths.push(current);
      current = '';
    }
  }
  return paths;
}

/** Une part, de `from` à `to` tours ; `inner` : le trou d'un anneau */
export function slicePath(radius: number, inner: number, from: number, to: number): string {
  // Un cercle entier ne se dessine pas en un arc
  const end = Math.min(to, from + 0.99999);
  const at = (turn: number, r: number) => {
    const angle = (turn - 0.25) * 2 * Math.PI;
    return `${(Math.cos(angle) * r).toFixed(3)},${(Math.sin(angle) * r).toFixed(3)}`;
  };
  const large = end - from > 0.5 ? 1 : 0;
  const outside = `M${at(from, radius)}A${radius},${radius} 0 ${large} 1 ${at(end, radius)}`;
  return inner
    ? `${outside}L${at(end, inner)}A${inner},${inner} 0 ${large} 0 ${at(from, inner)}Z`
    : `${outside}L0,0Z`;
}
