/** Le fil spiralé, tracé en direct : une spire après l'autre, éclairée d'en haut à gauche comme sur les images de la marque */
type Point = [number, number];

const TURNS = 72;
const PITCH = 0.56;
/** L'ombre est posée quelques spires en avance : elle tombe sur ce que le fil recouvre, jamais sur la spire voisine */
const AHEAD = 4;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);

const LIGHT = [-0.36, -0.62, 0.7] as const;
const SHINE = (() => {
  const half = [LIGHT[0], LIGHT[1], LIGHT[2] + 1];
  const length = Math.hypot(...half);
  return half.map((v) => v / length);
})();

/** Une spire par orientation : la lumière reste à sa place quand le fil tourne */
function turnImages(thick: number): HTMLCanvasElement[] {
  const size = Math.ceil(thick * 1.24);
  const [along, across] = [thick * 0.318, thick * 0.5];
  return Array.from({ length: TURNS }, (_, n) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(size, size);
    const angle = (n / TURNS) * Math.PI - 0.24;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const [dx, dy] = [x + 0.5 - size / 2, y + 0.5 - size / 2];
        const u = (dx * cos + dy * sin) / along;
        const v = (dy * cos - dx * sin) / across;
        const edge = Math.abs(u) ** 2.5 + Math.abs(v) ** 3.2;
        if (edge > 1.16) continue;
        const nu = Math.sign(u) * Math.abs(u) ** 1.5 * 0.96;
        const nv = Math.sign(v) * Math.abs(v) ** 2 * 0.96;
        const nz = Math.sqrt(Math.max(0.03, 1 - nu * nu - nv * nv));
        const [nx, ny] = [nu * cos - nv * sin, nu * sin + nv * cos];
        const lit = clamp(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
        const shine = Math.max(0, nx * SHINE[0]! + ny * SHINE[1]! + nz * SHINE[2]!);
        const base =
          lit < 0.6
            ? mix([3, 58, 16], [16, 160, 46], lit / 0.6)
            : mix([16, 160, 46], [38, 205, 70], (lit - 0.6) / 0.4);
        const color = mix(base, [240, 255, 242], clamp(shine ** 58 * 1.7 - 0.12));
        const alpha = Math.round(255 * clamp((1.16 - edge) / 0.2));
        image.data.set([...color.map(Math.round), alpha], (y * size + x) * 4);
      }
    context.putImageData(image, 0, 0);
    return canvas;
  });
}

function shadeImage(thick: number): HTMLCanvasElement {
  const size = Math.ceil(thick * 1.6);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const middle = size / 2;
  const fade = context.createRadialGradient(
    middle,
    middle,
    thick * 0.4,
    middle,
    middle,
    thick * 0.55,
  );
  fade.addColorStop(0, 'rgb(6 84 28 / 40%)');
  fade.addColorStop(1, 'rgb(6 84 28 / 0%)');
  context.fillStyle = fade;
  context.fillRect(0, 0, size, size);
  return canvas;
}

export interface CordKit {
  turns: HTMLCanvasElement[];
  shade: HTMLCanvasElement;
}
/** `thick` en pixels du canevas */
export const cordKit = (thick: number): CordKit => ({
  turns: turnImages(thick),
  shade: shadeImage(thick),
});

export interface Cord {
  to: (x: number, y: number) => void;
  end: () => void;
  /** Longueur déjà tirée, en épaisseurs de fil */
  drawn: () => number;
}
/** Rien n'est effacé : on ajoute des spires au bout */
export function cord(context: CanvasRenderingContext2D, thick: number, kit: CordKit): Cord {
  const pitch = thick * PITCH;
  const queue: { x: number; y: number; turn: number }[] = [];
  let last: Point | null = null;
  let spare = 0;
  let count = 0;
  const half = (value: number) => Math.round(value * 2) / 2;
  const stamp = (image: HTMLCanvasElement, x: number, y: number) =>
    context.drawImage(image, half(x - image.width / 2), half(y - image.height / 2));
  const lay = () => {
    const next = queue.shift();
    if (next) stamp(kit.turns[next.turn]!, next.x, next.y);
  };
  return {
    to(x, y) {
      if (!last) {
        last = [x, y];
        return;
      }
      const [fromX, fromY] = last;
      const far = Math.hypot(x - fromX, y - fromY);
      if (!far) return;
      const angle = Math.atan2(y - fromY, x - fromX) / Math.PI;
      const turn = ((Math.round(angle * TURNS) % TURNS) + TURNS) % TURNS;
      for (let at = pitch - spare; at <= far; at += pitch) {
        const spot = {
          x: fromX + ((x - fromX) * at) / far,
          y: fromY + ((y - fromY) * at) / far,
          turn,
        };
        stamp(kit.shade, spot.x + thick * 0.24, spot.y + thick * 0.28);
        queue.push(spot);
        count++;
        if (queue.length > AHEAD) lay();
      }
      spare = (spare + far) % pitch;
      last = [x, y];
    },
    end() {
      while (queue.length) lay();
    },
    drawn: () => count * PITCH,
  };
}

/** Courbe douce qui passe par tous les points, découpée en petits segments (Catmull-Rom) */
export function smooth(points: Point[], step = 14): Point[] {
  return points.slice(0, -1).flatMap((b, i) => {
    const [a, c, d] = [points[i - 1] ?? b, points[i + 1]!, points[i + 2] ?? points[i + 1]!];
    return Array.from({ length: step }, (_, n): Point => {
      const t = n / step;
      const f = (k: 0 | 1) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      return [f(0), f(1)];
    });
  });
}

// prettier-ignore
/** « allo » d'un seul trait. Hauteur des petites lettres : 100, ligne de base : 100. */
export const ALLO: Point[] = [
  [-1600, 100], [-500, 100], [-170, 100], [-86, 90], [0, 56], [78, 14], [56, -5], [14, 8], [-10, 52], [6, 92],
  [42, 100], [76, 68], [97, 4], [95, 54], [107, 92], [142, 92], [188, 44], [222, -44], [224, -118], [200, -138],
  [182, -100], [178, 0], [190, 80], [224, 96], [270, 46], [304, -44], [306, -118], [282, -138], [264, -100],
  [260, 0], [272, 80], [306, 98], [356, 72], [400, 20], [430, 0], [392, -4], [362, 40], [372, 90], [412, 102],
  [450, 70], [454, 24], [430, 0], [444, 26], [486, 38], [540, 38], [596, 66], [660, 96], [740, 100], [900, 100],
  [2200, 100],
];
