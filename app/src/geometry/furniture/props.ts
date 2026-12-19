// Small objects that dress the furniture: books, vases, bowls, lamps, screens, crockery.
// All positions are in the owning item's local frame (metres); z = height of the surface the prop stands on.
import * as THREE from 'three';
import { Kit, cushionGeo } from './kit';
import { grow, pot } from './plants';

const BOOKS = ['furn:book1', 'furn:book2', 'furn:book3', 'furn:book4', 'furn:book5', 'furn:book6'];

/** Stack of n books lying flat. */
export function bookStack(k: Kit, x: number, y: number, z: number, n = 3, rz = 0) {
  let h = z;
  for (let i = 0; i < n; i++) {
    const w = k.rand(0.17, 0.24), d = k.rand(0.24, 0.3), t = k.rand(0.018, 0.04);
    const o = { rz: rz + k.rand(-0.12, 0.12) };
    k.box(k.pick(BOOKS), x, y, h, w, d, t, o);
    k.box('furn:paper', x + 0.004 * Math.cos(o.rz), y + 0.004 * Math.sin(o.rz), h + 0.003, w + 0.001, d - 0.008, t - 0.006, o);
    h += t;
  }
  return h;
}

/** Row of standing books along local x from x0 to x1 (spines to the front = −y). Leaves some gaps; returns nothing. */
export function bookRow(k: Kit, x0: number, x1: number, yBack: number, z: number, depth: number, maxH: number, fill = 0.8) {
  let x = x0 + 0.004;
  const end = x0 + (x1 - x0) * fill;
  while (x < end - 0.02) {
    const t = k.rand(0.016, 0.042), h = Math.min(maxH - 0.02, k.rand(0.17, 0.27)), d = Math.min(depth - 0.02, k.rand(0.13, 0.19));
    if (x + t > end) break;
    k.box(k.pick(BOOKS), x + t / 2, yBack - 0.01 - d / 2, z, t - 0.0015, d, h);
    x += t;
    if (k.rng() < 0.06) x += k.rand(0.01, 0.03);
  }
  // one leaning book at the end of the row
  if (x < x1 - 0.08) k.box(k.pick(BOOKS), x + 0.035, yBack - 0.09, z + 0.004, 0.025, 0.15, 0.22, { ry: -0.28 });
}

/** Ceramic / glass vase, optionally with dry stems or a few leaves. */
export function vase(k: Kit, x: number, y: number, z: number, h = 0.26, mat = 'furn:ceramicMatte', stems: 'dry' | 'leaf' | 'none' = 'dry', r = 0.06) {
  k.lathe(mat, x, y, z, [[0.001, 0], [r * 0.6, 0], [r * 0.95, h * 0.25], [r, h * 0.45], [r * 0.7, h * 0.75], [r * 0.38, h * 0.92], [r * 0.45, h], [r * 0.34, h], [r * 0.3, h * 0.9], [0.001, h * 0.9]], 16);
  if (stems === 'dry') {
    for (let i = 0; i < 7; i++) {
      const a = k.rand(0, 6.283), l = k.rand(0.28, 0.5), sp = k.rand(0.04, 0.16);
      k.rod('furn:reed', [x, y, z + h * 0.85], [x + Math.cos(a) * sp, y + Math.sin(a) * sp, z + h + l], 0.0022, 4);
      k.sphere('furn:reedHead', x + Math.cos(a) * sp, y + Math.sin(a) * sp, z + h + l, 0.011, [1, 1, 2.6], 6);
    }
  } else if (stems === 'leaf') grow(k, 'monstera', x, y, z + h * 0.9, 0.34, 0.2);
}

export function bowl(k: Kit, x: number, y: number, z: number, r = 0.13, mat = 'furn:ceramicMatte', fruit = false) {
  k.lathe(mat, x, y, z, [[0.001, 0], [r * 0.45, 0], [r * 0.8, r * 0.22], [r, r * 0.5], [r * 0.96, r * 0.5], [r * 0.76, r * 0.25], [r * 0.4, r * 0.08], [0.001, r * 0.08]], 18);
  if (fruit) {
    const cols = ['furn:fruitOrange', 'furn:fruitGreen', 'furn:fruitRed', 'furn:fruitOrange'];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; const rr = i === 4 ? 0 : r * 0.38; k.sphere(cols[i % 4], x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + r * (i === 4 ? 0.42 : 0.3), r * 0.26, [1, 1, 0.95], 9); }
  }
}

/** Round tray with a candle and a small jar. */
export function tray(k: Kit, x: number, y: number, z: number, r = 0.15, mat = 'furn:brass') {
  k.lathe(mat, x, y, z, [[0.001, 0], [r, 0], [r, 0.02], [r - 0.006, 0.02], [r - 0.006, 0.006], [0.001, 0.006]], 20);
  k.cyl('furn:candle', x - r * 0.3, y + r * 0.1, z + 0.006, 0.035, 0.08, 12);
  k.cyl('furn:ceramicMatte', x + r * 0.35, y - r * 0.2, z + 0.006, 0.028, 0.05, 10, 0.022);
}

/** Table lamp: turned base + drum shade (unlit). */
export function tableLamp(k: Kit, x: number, y: number, z: number, h = 0.46, base = 'furn:ceramicMatte', shade = 'furn:lampShade') {
  const bh = h * 0.52;
  k.lathe(base, x, y, z, [[0.001, 0], [0.055, 0], [0.06, 0.012], [0.035, 0.03], [0.07, bh * 0.45], [0.06, bh * 0.75], [0.018, bh * 0.95], [0.012, bh], [0.001, bh]], 16);
  k.cyl('furn:brass', x, y, z + bh, 0.006, h * 0.12, 6);
  const s0 = z + bh + h * 0.06, sh = h * 0.42;
  const g = new THREE.CylinderGeometry(0.105, 0.13, sh, 20, 1, true);
  k.place(shade, g, x, y, s0 + sh / 2);
}

export function laptop(k: Kit, x: number, y: number, z: number, rz = 0) {
  const c = Math.cos(rz), s = Math.sin(rz), t = 0.3;
  k.rbox('furn:alu', x, y, z, 0.32, 0.22, 0.012, 0.004, 1, { rz });
  k.box('furn:plasticBlack', x - s * 0.02, y + c * 0.02, z + 0.0122, 0.27, 0.1, 0.001, { rz });
  // screen leaning back by t, hinged at the back edge of the base
  const off = 0.11 + 0.105 * Math.sin(t);
  const bx = x - s * off, by = y + c * off, cz = z + 0.012 + 0.105 * Math.cos(t);
  k.rbox('furn:alu', bx, by, cz - 0.105, 0.32, 0.008, 0.21, 0.003, 1, { rz, rx: t });
  const n = 0.0045;
  k.box('furn:screen', bx + s * Math.cos(t) * n, by - c * Math.cos(t) * n, cz + Math.sin(t) * n - 0.095, 0.3, 0.001, 0.19, { rz, rx: t });
}

/** Flat monitor on a stand, screen faces −y (rotated by rz). */
export function monitor(k: Kit, x: number, y: number, z: number, w = 0.61, rz = 0) {
  const h = w * 0.5625 + 0.02;
  k.rbox('furn:plasticBlack', x, y, z, 0.22, 0.16, 0.012, 0.004, 1, { rz });
  k.box('furn:plasticBlack', x, y + 0.02, z + 0.012, 0.04, 0.02, 0.12, { rz });
  k.rbox('furn:plasticBlack', x, y, z + 0.1, w, 0.022, h, 0.006, 1, { rz });
  const c = Math.cos(rz), s = Math.sin(rz);
  k.box('furn:screen', x + s * 0.0115, y - c * 0.0115, z + 0.1 + 0.012, w - 0.016, 0.002, h - 0.03, { rz });
}

export function keyboard(k: Kit, x: number, y: number, z: number, rz = 0) {
  k.rbox('furn:plasticGrey', x, y, z, 0.36, 0.12, 0.014, 0.004, 1, { rz });
  k.box('furn:plasticBlack', x, y, z + 0.0142, 0.34, 0.1, 0.002, { rz });
  const c = Math.cos(rz), s = Math.sin(rz);
  k.sphere('furn:plasticBlack', x + c * 0.26, y + s * 0.26, z + 0.008, 0.03, [1, 1.7, 0.55], 8, { rz });
}

/** Small framed photo standing on a surface. */
export function photoFrame(k: Kit, x: number, y: number, z: number, rz = 0, w = 0.13, h = 0.18) {
  const c = Math.cos(rz), s = Math.sin(rz), t = 0.2, n = 0.0065;
  k.rbox('furn:black', x, y, z, w, 0.012, h, 0.003, 1, { rz, rx: t });
  k.box('furn:paper', x + s * Math.cos(t) * n, y - c * Math.cos(t) * n, z + h / 2 + Math.sin(t) * n - (h - 0.035) / 2, w - 0.03, 0.001, h - 0.035, { rz, rx: t });
}

/** Small plant in a pot standing on a surface. */
export function smallPlant(k: Kit, x: number, y: number, z: number, species = 'snake', r = 0.07, H = 0.3, style = 'white') {
  const soil = pot(k, x, y, z, r, r * 1.6, style, 'cyl');
  grow(k, species, x, y, soil, H, Math.max(r * 2, 0.16));
}

/** Crockery on a shelf between x0…x1: plate stacks, bowls, glasses. */
export function crockery(k: Kit, x0: number, x1: number, y: number, z: number, glass = false) {
  let x = x0 + 0.08;
  let i = Math.floor(k.rng() * 3);
  while (x < x1 - 0.07) {
    const kind = i++ % 3;
    if (kind === 0) { const n = Math.round(k.rand(4, 8)); k.cyl('furn:ceramic', x, y, z, 0.085, n * 0.008, 14, 0.105); x += 0.25; }
    else if (kind === 1) { for (let j = 0; j < 2; j++) bowl(k, x, y, z + j * 0.035, 0.07, 'furn:ceramic'); x += 0.19; }
    else { for (let j = 0; j < 3; j++) k.cyl(glass ? 'furn:glassware' : 'furn:ceramicMatte', x + j * 0.075, y + (j % 2) * 0.03, z, 0.028, 0.11, 10, 0.034); x += 0.28; }
  }
}

/** Folded towel / throw lying on a surface. */
export function foldedCloth(k: Kit, mat: string, x: number, y: number, z: number, sx: number, sy: number, layers = 2, rz = 0) {
  for (let i = 0; i < layers; i++) k.place(mat, cushionGeo(sx - i * 0.01, sy - i * 0.01, 0.03, { re: 0.013, rc: 0.02, crown: 0.004, k: 2, m: 2 }), x, y, z + 0.015 + i * 0.028, { rz });
}
