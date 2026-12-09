import { hash } from "../math.js";

const F2 = .5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRADIENTS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];

export function makeSimplex(seed) {
  const permutation = Uint8Array.from({length: 256}, (_, i) => i);
  for (let i = permutation.length - 1; i > 0; i--) {
    const j = Math.floor(hash(i, seed, 91) * (i + 1));
    [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
  }

  function corner(i, j, x, y) {
    const falloff = .5 - x * x - y * y;
    if (falloff <= 0) return 0;
    const gradient = GRADIENTS[permutation[(i + permutation[j & 255]) & 255] & 7];
    return falloff ** 4 * (gradient[0] * x + gradient[1] * y);
  }

  return function simplex(x, y) {
    const skew = (x + y) * F2;
    const i = Math.floor(x + skew);
    const j = Math.floor(y + skew);
    const unskew = (i + j) * G2;
    const a = x - i + unskew;
    const b = y - j + unskew;
    const stepI = a > b ? 1 : 0;
    const stepJ = 1 - stepI;
    return 70 * (corner(i, j, a, b)
      + corner(i + stepI, j + stepJ, a - stepI + G2, b - stepJ + G2)
      + corner(i + 1, j + 1, a - 1 + 2 * G2, b - 1 + 2 * G2));
  };
}
