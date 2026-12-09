export const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
export const mix = (a, b, weight) => a + (b - a) * weight;

export function hash(x, y, salt = 0) {
  let n = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ Math.imul(salt + 1, 0x6c8e9cf5);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

const gradients = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7071, .7071],
  [-.7071, .7071], [.7071, -.7071], [-.7071, -.7071]];

function gradientDot(i, j, x, y, salt) {
  const gradient = gradients[Math.floor(hash(i, j, salt) * gradients.length)];
  return gradient[0] * x + gradient[1] * y;
}

export function perlin(x, y, salt = 0) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = x - i;
  const b = y - j;
  const top = mix(gradientDot(i, j, a, b, salt), gradientDot(i + 1, j, a - 1, b, salt), fade(a));
  const bottom = mix(gradientDot(i, j + 1, a, b - 1, salt), gradientDot(i + 1, j + 1, a - 1, b - 1, salt), fade(a));
  return mix(top, bottom, fade(b));
}

export function approach(current, target, amount, epsilon) {
  return Math.abs(current - target) <= epsilon ? target : mix(current, target, amount);
}
