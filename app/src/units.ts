import type { Poly } from './types';

/** inches → metres */
export const K = 0.0254;

/** Format inches as feet-inches, e.g. 152 → 12'-8". Rounds to the nearest 1/4". */
export function ftIn(inches: number): string {
  const neg = inches < 0;
  let q = Math.round(Math.abs(inches) * 4) / 4;
  let ft = Math.floor(q / 12);
  let inch = q - ft * 12;
  if (inch >= 12) { ft += 1; inch -= 12; }
  const frac = inch % 1;
  const whole = Math.floor(inch);
  const fracStr = frac === 0 ? '' : frac === 0.25 ? '¼' : frac === 0.5 ? '½' : '¾';
  return `${neg ? '-' : ''}${ft}'-${whole}${fracStr}"`;
}

export const metres = (inches: number, digits = 2) => `${(inches * K).toFixed(digits)} m`;

export function polyArea(p: Poly): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

export function polyBBox(p: Poly) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of p) {
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, d: maxY - minY };
}

export function pointInPoly(x: number, y: number, p: Poly): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Area centroid; falls back to bbox centre if the centroid is outside (L-shapes). */
export function polyLabelPoint(p: Poly): [number, number] {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    const f = x1 * y2 - x2 * y1;
    a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  if (Math.abs(a) > 1e-9) {
    cx /= 3 * a; cy /= 3 * a;
    if (pointInPoly(cx, cy, p)) return [cx, cy];
  }
  const b = polyBBox(p);
  const c: [number, number] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  if (pointInPoly(c[0], c[1], p)) return c;
  // last resort: centre of the first triangle-ish
  return [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3];
}
