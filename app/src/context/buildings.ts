// Procedural architecture for the neighbouring buildings (pure geometry; node-safe).
//  • LOD0 (≤ R_LOD0 from the house): real recessed windows, frames, grilles, balconies with railings, chajjas, gates, shutters.
//  • LOD1 (rest of the detailed ring): the same massing with a facade atlas (one tile per bay × storey).
//  • far ring: plain coloured masses for the skyline.
// The look follows what stands in Saraswathi Nagar / Vijayanagar: 2–4 storey RCC houses built to the plot line, painted
// plaster in whites, creams and muted pastels, bare cement party walls, terraces with stair head-rooms and black water tanks.
import { ctx, HOUSE, nearBuildings, R_LOD0, type Bld, type Pt } from './data';
import { frameOf, GeoWriter, insetPoly, mixRGB, mulberry32, mulRGB, polyArea, rgb, type Frame, type RGB, type Rnd } from './writer';

// ------------------------------------------------------------------ facade atlas layout (drawn in textures.ts)
export const ATLAS_N = 4;
export const T = {
  BLANK: 0, WINDOW: 1, WIDE: 2, BALCONY: 3,
  VENT: 4, WINDOW_AC: 5, TWIN: 6, MODERN: 7,
  SHUTTER: 8, GATE: 9, DOOR: 10, SHOPFRONT: 11,
  JALI: 12, BALCONY_RAIL: 13, PIPE: 14, SHUTTER2: 15,
} as const;
export function tileUV(i: number): [number, number, number, number] {
  const c = i % ATLAS_N, r = Math.floor(i / ATLAS_N), e = 0.6 / 1024;
  return [c / ATLAS_N + e, 1 - (r + 1) / ATLAS_N + e, (c + 1) / ATLAS_N - e, 1 - r / ATLAS_N - e];
}

// ------------------------------------------------------------------ palette
const WALLS = ['#efe9dc', '#f2eee4', '#e9e1cd', '#e6dcc0', '#ead9a8', '#e3c79c', '#e6c3a6', '#e0b8ac', '#d9c2c6', '#c5d3df', '#b7cbd9',
  '#c3d6c0', '#d2dcc0', '#cdc6dd', '#d8d4cc', '#c9c7c2', '#e8e4da', '#f0e6d2', '#dfd0b6', '#cfa98c', '#b9c9c4', '#ede3c8', '#f4f0e8', '#e2d6c2'];
const ACCENTS = ['#a9573f', '#8c4a3a', '#5d6470', '#3f4a5a', '#7a5a44', '#6f7f6a', '#b88a4a', '#8a8a86', '#934f58', '#4f6f7f'];
const TRIMS = ['#f4f2ec', '#f4f2ec', '#3a2a20', '#5a4030', '#2a2c30', '#6e7176', '#e8e2d2'];
const CEMENT = '#a8a49b';
const ROOFS = ['#a09c94', '#96928a', '#8e4d3d', '#9a5a48', '#d6d3cb', '#7c7972', '#aaa69c', '#b3aea2'];
const SHUTTERS = ['#9aa3a8', '#7f8f9a', '#8a9a86', '#c8c0aa', '#6f7780', '#a89a8a'];
const SIGNS = ['#2f4f73', '#7a2f2a', '#2f5a48', '#e3d9b8', '#3a3a3e', '#a8742c', '#e9e6df'];
const GATES = ['#22252a', '#3a2a22', '#2c3a4a', '#4a4d52', '#5a2a26'];
const pick = <X,>(r: Rnd, a: readonly X[]) => a[Math.floor(r() * a.length) % a.length];

interface Style {
  wall: RGB; wallLo: RGB; accent: RGB; parapet: RGB; trim: RGB; side: RGB; plinth: RGB; roof: RGB; slab: RGB;
  bay: number; grille: boolean; chajja: number; recess: number; winW: number; winH: number; railing: 0 | 1 | 2; band: boolean;
  gate: RGB; shutter: RGB; glassTint: RGB;
}
function styleOf(b: Bld): Style {
  const r = mulberry32(b.seed ^ 0x51ed);
  const inst = (b.flags & 2) !== 0;
  const wall = inst ? rgb(pick(r, ['#c9c6bf', '#d5d0c4', '#bfc4c8', '#dcd6c6'])) : rgb(pick(r, WALLS), 0.9 + r() * 0.1);
  const u = r();
  const accent = u < 0.4 ? mulRGB(wall, 0.82) : u < 0.68 ? rgb('#f1eee8') : rgb(pick(r, ACCENTS));
  const sideBare = r() < 0.3;
  return {
    wall, wallLo: mixRGB(wall, rgb('#8c8478'), 0.22), accent,
    parapet: r() < 0.5 ? accent : wall,
    trim: rgb(pick(r, TRIMS)),
    side: sideBare ? rgb(CEMENT, 0.9 + r() * 0.2) : mixRGB(wall, rgb('#a09a90'), 0.3),
    plinth: mixRGB(r() < 0.4 ? rgb('#6f6a62') : wall, rgb('#6a655d'), 0.45),
    roof: rgb(pick(r, ROOFS), 0.9 + r() * 0.15),
    slab: mulRGB(wall, 0.9),
    bay: inst ? 3.6 + r() * 0.6 : 2.7 + r() * 0.7,
    grille: r() < 0.6, chajja: r() < 0.75 ? 0.4 + r() * 0.25 : 0, recess: 0.12 + r() * 0.08,
    winW: 1.15 + r() * 0.5, winH: 1.2 + r() * 0.25, railing: (r() < 0.4 ? 0 : r() < 0.6 ? 1 : 2) as 0 | 1 | 2, band: r() < 0.55,
    gate: rgb(pick(r, GATES)), shutter: rgb(pick(r, SHUTTERS)),
    glassTint: rgb(pick(r, ['#ffffff', '#e8f0ff', '#f0ffe8', '#fff0e0'])),
  };
}

export interface BldOut { wall: GeoWriter; facade: GeoWriter; glass: GeoWriter; paint: GeoWriter }

const floorBase = (b: Bld, k: number) => (k === 0 ? 0 : b.plinth + b.gh + (k - 1) * b.fh);
const floorTop = (b: Bld, k: number) => b.plinth + b.gh + k * b.fh;

function inPoly(x: number, y: number, p: Pt[]) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// ------------------------------------------------------------------ roof (both LODs)
function roof(b: Bld, o: BldOut, st: Style, r: Rnd, detail: boolean) {
  const p = b.p, n = p.length, H = b.H, top = H + b.par;
  const inner = insetPoly(p, 0.14);
  const capCol = mixRGB(st.parapet, rgb('#8a857c'), 0.35);
  for (let i = 0; i < n; i++) {
    const a = p[i], c = p[(i + 1) % n], ia = inner[i], ic = inner[(i + 1) % n];
    o.wall.quad(a[0], a[1], top, c[0], c[1], top, ic[0], ic[1], top, ia[0], ia[1], top, capCol);
    o.wall.wall(ic[0], ic[1], ia[0], ia[1], H, top, mulRGB(st.side, 0.92));
  }
  o.wall.cap(inner, H + 0.01, st.roof);
  if (polyArea(p) < 34) return;
  // stair head-room near a corner, aligned with the longest edge
  let li = 0, ll = 0;
  for (let i = 0; i < n; i++) { const a = p[i], c = p[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > ll) { ll = l; li = i; } }
  const ang = Math.atan2(p[(li + 1) % n][1] - p[li][1], p[(li + 1) % n][0] - p[li][0]);
  const corner = p[Math.floor(r() * n) % n];
  const hasHead = b.floors >= 2 && r() < 0.85;
  const hw = 2.3 + r() * 0.8, hd = 2.8 + r() * 0.9, hh = 2.25 + r() * 0.3;
  let hx = b.cx + (corner[0] - b.cx) * 0.52, hy = b.cy + (corner[1] - b.cy) * 0.52;
  const fits = (x: number, y: number, w: number, d: number) => {
    const tx = Math.cos(ang), ty = Math.sin(ang);
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) if (!inPoly(x + (tx * su * w) / 2 - (ty * sv * d) / 2, y + (ty * su * w) / 2 + (tx * sv * d) / 2, inner)) return false;
    return true;
  };
  let headOK = hasHead && fits(hx, hy, hw + 0.3, hd + 0.3);
  if (hasHead && !headOK) { hx = b.cx; hy = b.cy; headOK = fits(hx, hy, hw + 0.3, hd + 0.3); }
  if (headOK) {
    o.wall.box(hx, hy, H, hw, hd, hh, ang, st.wall, 15);
    o.wall.box(hx, hy, H + hh, hw + 0.3, hd + 0.3, 0.12, ang, mulRGB(st.accent, 0.95), 63);
    if (detail) { // door on one side
      const F: Frame = { ox: hx - (Math.cos(ang) * hw) / 2 - (Math.sin(ang) * hd) / 2, oy: hy - (Math.sin(ang) * hw) / 2 + (Math.cos(ang) * hd) / 2, tx: Math.cos(ang), ty: Math.sin(ang), nx: Math.sin(ang), ny: -Math.cos(ang), L: hw };
      o.paint.fquad(F, hw / 2 - 0.42, hw / 2 + 0.42, hd + 0.012, 0.02 + H, H + 2.0, rgb('#4a3a2e'));
    }
  }
  // water tank(s): black "Sintex" cylinders, mostly on the head-room slab
  const tanks = r() < 0.88 ? (r() < 0.25 ? 2 : 1) : 0;
  for (let t = 0; t < tanks; t++) {
    const onHead = headOK && (t === 0 ? r() < 0.75 : false);
    const tr = 0.52 + r() * 0.2, th = 1.05 + r() * 0.45;
    let tx = hx + (r() - 0.5) * 0.5, ty = hy + (r() - 0.5) * 0.6, base = H + hh + 0.12;
    if (!onHead) {
      const c2 = p[Math.floor(r() * n) % n];
      tx = b.cx + (c2[0] - b.cx) * 0.45; ty = b.cy + (c2[1] - b.cy) * 0.45; base = H + 0.55;
      if (!inPoly(tx, ty, inner) || (headOK && Math.hypot(tx - hx, ty - hy) < 2.4)) continue;
      o.wall.box(tx, ty, H, tr * 1.7, tr * 1.7, 0.55, ang, rgb('#8f8b84'), 31); // masonry stand
    }
    const u = r();
    const tc = u < 0.72 ? rgb('#16171a') : u < 0.86 ? rgb('#d9d6cc') : rgb('#2f5d8a');
    const seg = detail ? 12 : 7;
    o.paint.cyl(tx, ty, base, base + th * 0.82, tr, tr, seg, tc);
    o.paint.cyl(tx, ty, base + th * 0.82, base + th, tr, tr * 0.34, seg, tc, mulRGB(tc, 1.3));
  }
  // sheet-roofed terrace shed (very common here): thin tilted roof on posts
  if (b.floors >= 2 && polyArea(p) > 60 && r() < 0.16) {
    const sw = Math.min(ll * 0.6, 5.5), sd = 3.2 + r() * 1.5;
    const sx = b.cx - (corner[0] - b.cx) * 0.3, sy = b.cy - (corner[1] - b.cy) * 0.3;
    if (fits(sx, sy, sw, sd) && !(headOK && Math.hypot(sx - hx, sy - hy) < 3.6)) {
      const tx = Math.cos(ang), ty = Math.sin(ang), sc = rgb(pick(r, ['#5f7f66', '#5a7388', '#8a8f94', '#a3a7a8', '#7a5a4a']));
      const cn = (su: number, sv: number): Pt => [sx + (tx * su * sw) / 2 - (ty * sv * sd) / 2, sy + (ty * su * sw) / 2 + (tx * sv * sd) / 2];
      const a = cn(-1, -1), c = cn(1, -1), d = cn(1, 1), e = cn(-1, 1), lo = H + 2.25, hi = H + 2.85;
      o.paint.quad(a[0], a[1], lo, c[0], c[1], lo, d[0], d[1], hi, e[0], e[1], hi, sc);
      o.paint.quad(e[0], e[1], hi - 0.02, d[0], d[1], hi - 0.02, c[0], c[1], lo - 0.02, a[0], a[1], lo - 0.02, mulRGB(sc, 0.6));
      for (const q of [a, c, d, e]) o.paint.box(q[0] * 0.96 + sx * 0.04, q[1] * 0.96 + sy * 0.04, H, 0.07, 0.07, q === a || q === c ? 2.25 : 2.85, ang, rgb('#6b6e72'), 15);
    }
  }
}

// ------------------------------------------------------------------ LOD1: atlas facades
function columnTypes(r: Rnd, nb: number): string[] {
  const cols: string[] = new Array(nb).fill('W');
  if (nb === 1) { cols[0] = r() < 0.5 ? 'B' : 'W'; return cols; }
  if (r() < 0.75) { const j = Math.floor(r() * nb) % nb; cols[j] = 'B'; if (nb >= 3 && r() < 0.5) cols[Math.min(nb - 1, j + 1)] = 'B'; }
  if (nb >= 3 && r() < 0.35) { const j = r() < 0.5 ? 0 : nb - 1; if (cols[j] === 'W') cols[j] = 'S'; }
  if (nb >= 4 && r() < 0.3) { const j = Math.floor(r() * nb) % nb; if (cols[j] === 'W') cols[j] = 'X'; }
  return cols;
}
function groundTypes(r: Rnd, nb: number, shop: boolean, inst: boolean): string[] {
  const g: string[] = new Array(nb).fill('W');
  if (inst) { g[Math.floor(nb / 2)] = 'D'; return g; }
  if (shop) { for (let j = 0; j < nb; j++) g[j] = r() < 0.8 ? 'H' : 'W'; g[Math.floor(r() * nb) % nb] = nb > 1 ? 'D' : 'H'; return g; }
  const gate = Math.floor(r() * nb) % nb; g[gate] = 'G';
  if (nb >= 2) { let d = (gate + 1 + Math.floor(r() * (nb - 1))) % nb; if (d === gate) d = (gate + 1) % nb; g[d] = 'D'; }
  return g;
}

function lod1(b: Bld, o: BldOut, st: Style) {
  const r = mulberry32(b.seed ^ 0x9e37);
  const p = b.p, n = p.length, top = b.H + b.par, shop = (b.flags & 1) !== 0, inst = (b.flags & 2) !== 0;
  for (let i = 0; i < n; i++) {
    const a = p[i], c = p[(i + 1) % n];
    const F = frameOf(a[0], a[1], c[0], c[1]);
    const street = ((b.mask >> i) & 1) === 1;
    if (!street || F.L < 2.2) {
      o.wall.wall(a[0], a[1], c[0], c[1], 0, top, mulRGB(st.side, 0.9), undefined, st.side);
      if (!street && F.L > 4.5 && r() < 0.7) { // a few small rear / side windows
        const u0 = F.L * (0.2 + r() * 0.4);
        for (let k = 1; k < b.floors; k++) o.facade.fquad(F, u0, u0 + 2.2, 0.01, floorBase(b, k) + 0.3, floorBase(b, k) + 2.5, st.side, tileUV(r() < 0.6 ? T.VENT : T.WINDOW));
      }
      continue;
    }
    const nb = Math.max(1, Math.round(F.L / st.bay)), bw = F.L / nb;
    const cols = columnTypes(r, nb), g = groundTypes(r, nb, shop, inst);
    o.wall.fquad(F, 0, F.L, 0, b.H, top, st.parapet);
    for (let k = 0; k < b.floors; k++) {
      const h0 = floorBase(b, k), h1 = floorTop(b, k);
      for (let j = 0; j < nb; j++) {
        let t: number, col: RGB = st.wall;
        if (k === 0) {
          const e = g[j];
          t = e === 'H' ? (r() < 0.7 ? T.SHUTTER : T.SHOPFRONT) : e === 'G' ? T.GATE : e === 'D' ? T.DOOR : r() < 0.7 ? T.WINDOW : T.BLANK;
        } else {
          const e = cols[j];
          t = e === 'B' ? (st.railing === 0 ? T.BALCONY : T.BALCONY_RAIL) : e === 'S' ? T.JALI : e === 'X' ? (r() < 0.5 ? T.BLANK : T.PIPE)
            : inst ? T.MODERN : r() < 0.12 ? T.WINDOW_AC : st.winW > 1.45 ? T.WIDE : r() < 0.15 ? T.TWIN : T.WINDOW;
        }
        if (k === 0) col = mixRGB(st.wall, st.wallLo, 0.5);
        o.facade.fquad(F, j * bw, (j + 1) * bw, 0, h0, h1, col, tileUV(t), k === 0 ? st.wall : undefined);
      }
      // projecting balcony / chajja slab gives the massing some depth
      if (k > 0) {
        const j0 = cols.indexOf('B');
        if (j0 >= 0) {
          let j1 = j0; while (j1 + 1 < nb && cols[j1 + 1] === 'B') j1++;
          const d = 0.75 + (b.seed % 5) * 0.08;
          o.wall.fbox(F, j0 * bw + 0.05, (j1 + 1) * bw - 0.05, 0, d, h0 - 0.12, h0 + (st.railing === 0 ? 0.95 : 0.03), st.railing === 0 ? st.accent : st.slab, 61);
        } else if (st.chajja > 0 && k === b.floors - 1) {
          o.wall.fbox(F, 0, F.L, 0, st.chajja, h1 - 0.12, h1 - 0.02, st.slab, 61);
        }
      }
    }
  }
  roof(b, o, st, r, false);
}

// ------------------------------------------------------------------ LOD0: real facade geometry
function opening(o: BldOut, F: Frame, st: Style, a: number, b: number, s: number, t: number, depth: number) {
  const P = (u: number, w: number): Pt => [F.ox + F.tx * u + F.nx * w, F.oy + F.ty * u + F.ny * w];
  const a0 = P(a, 0), a1 = P(a, -depth), b0 = P(b, 0), b1 = P(b, -depth), rc = mulRGB(st.wall, 0.8);
  o.wall.wall(a0[0], a0[1], a1[0], a1[1], s, t, rc);
  o.wall.wall(b1[0], b1[1], b0[0], b0[1], s, t, rc);
  o.wall.quad(a0[0], a0[1], s, b0[0], b0[1], s, b1[0], b1[1], s, a1[0], a1[1], s, mulRGB(st.wall, 0.95));
  o.wall.quad(a1[0], a1[1], t, b1[0], b1[1], t, b0[0], b0[1], t, a0[0], a0[1], t, mulRGB(st.wall, 0.6));
}
function glazing(o: BldOut, F: Frame, st: Style, r: Rnd, a: number, b: number, s: number, t: number, depth: number, door = false) {
  const lit = r();
  const gc = lit < 0.22 ? rgb('#9a927f') : lit < 0.34 ? rgb('#6f7a80') : mulRGB(st.glassTint, 0.5 + r() * 0.5);
  o.glass.fquad(F, a, b, -depth, s, t, gc);
  const w = -depth + 0.025, fw = 0.05, tc = st.trim;
  o.paint.fquad(F, a, b, w, s, s + fw, tc); o.paint.fquad(F, a, b, w, t - fw, t, tc);
  o.paint.fquad(F, a, a + fw, w, s + fw, t - fw, tc); o.paint.fquad(F, b - fw, b, w, s + fw, t - fw, tc);
  const W = b - a, panes = door ? (W > 1.3 ? 2 : 1) : W > 1.9 ? 3 : W > 0.9 ? 2 : 1;
  for (let i = 1; i < panes; i++) { const u = a + (W * i) / panes; o.paint.fquad(F, u - fw / 2, u + fw / 2, w, s + fw, t - fw, tc); }
  if (!door && t - s > 1.3) o.paint.fquad(F, a + fw, b - fw, w, t - 0.38, t - 0.34, tc); // transom
  if (door) o.paint.fquad(F, a + fw, b - fw, w, s + fw, s + 0.32, tc);                    // kick panel
}
function grille(o: BldOut, F: Frame, a: number, b: number, s: number, t: number, c: RGB) {
  const w = -0.03;
  for (let h = s + 0.14; h < t - 0.05; h += 0.15) o.paint.fquad(F, a, b, w, h - 0.011, h + 0.011, c);
  const nv = Math.max(1, Math.round((b - a) / 0.55));
  for (let i = 1; i < nv; i++) { const u = a + ((b - a) * i) / nv; o.paint.fquad(F, u - 0.011, u + 0.011, w, s, t, c); }
}
/** Wall of a bay cell with one rectangular hole (a…b × s…t). */
function cellWall(o: BldOut, F: Frame, u0: number, u1: number, h0: number, h1: number, a: number, b: number, s: number, t: number, c: RGB, cLo?: RGB) {
  const lo = cLo ?? c;
  if (a > u0 + 1e-3) o.wall.fquad(F, u0, a, 0, h0, h1, lo, undefined, c);
  if (b < u1 - 1e-3) o.wall.fquad(F, b, u1, 0, h0, h1, lo, undefined, c);
  if (s > h0 + 1e-3) o.wall.fquad(F, a, b, 0, h0, s, lo, undefined, cLo ? mixRGB(lo, c, (s - h0) / (h1 - h0)) : c);
  if (t < h1 - 1e-3) o.wall.fquad(F, a, b, 0, t, h1, cLo ? mixRGB(lo, c, (t - h0) / (h1 - h0)) : c, undefined, c);
}
function railing(o: BldOut, x0: number, y0: number, x1: number, y1: number, h: number, st: Style, kind: 0 | 1 | 2) {
  const F = frameOf(x0, y0, x1, y1);
  if (kind === 0) { o.wall.fbox(F, 0, F.L, -0.1, 0, h, h + 0.95, st.accent, 63); return; }
  const mc = kind === 1 ? rgb('#b9bcc0') : rgb('#2a2c30');
  const base = kind === 2 ? 0.45 : 0.08;
  if (kind === 2) o.wall.fbox(F, 0, F.L, -0.1, 0, h, h + base, st.accent, 63);
  o.paint.fbox(F, 0, F.L, -0.06, -0.01, h + 0.96, h + 1.01, mc, 63);
  o.paint.fbox(F, 0, F.L, -0.045, -0.02, h + base, h + base + 0.03, mc, 59);
  const nbar = Math.max(2, Math.round(F.L / 0.13));
  for (let i = 0; i <= nbar; i++) { const u = (F.L * i) / nbar; o.paint.fbox(F, u - 0.009, u + 0.009, -0.044, -0.026, h + base, h + 0.96, mc, 15); }
}

function lod0(b: Bld, o: BldOut, st: Style) {
  const r = mulberry32(b.seed ^ 0x9e37);
  const p = b.p, n = p.length, top = b.H + b.par, shop = (b.flags & 1) !== 0, inst = (b.flags & 2) !== 0;
  for (let i = 0; i < n; i++) {
    const pa = p[i], pc = p[(i + 1) % n];
    const F = frameOf(pa[0], pa[1], pc[0], pc[1]);
    const P = (u: number, w: number): Pt => [F.ox + F.tx * u + F.nx * w, F.oy + F.ty * u + F.ny * w];
    const street = ((b.mask >> i) & 1) === 1;
    if (!street || F.L < 2.2) {
      o.wall.wall(pa[0], pa[1], pc[0], pc[1], 0, top, mulRGB(st.side, 0.88), undefined, st.side);
      if (!street && F.L > 5 && r() < 0.5) {
        const u0 = F.L * (0.2 + r() * 0.4);
        for (let k = 1; k < b.floors; k++) o.facade.fquad(F, u0, u0 + 2.2, 0.01, floorBase(b, k) + 0.3, floorBase(b, k) + 2.5, st.side, tileUV(r() < 0.6 ? T.VENT : T.WINDOW));
      }
      continue;
    }
    const m = Math.min(0.4, F.L * 0.06);
    const nb = Math.max(1, Math.round((F.L - 2 * m) / st.bay)), bw = (F.L - 2 * m) / nb;
    const cols = columnTypes(r, nb), g = groundTypes(r, nb, shop, inst);
    // end piers + parapet + floor bands
    o.wall.fquad(F, 0, m, 0, 0, b.H, st.wallLo, undefined, st.wall);
    o.wall.fquad(F, F.L - m, F.L, 0, 0, b.H, st.wallLo, undefined, st.wall);
    o.wall.fquad(F, 0, F.L, 0, b.H, top, st.parapet);
    o.wall.fbox(F, 0, F.L, 0, 0.05, top - 0.02, top + 0.05, mixRGB(st.parapet, rgb('#8a857c'), 0.3), 61);
    if (st.band) for (let k = 1; k <= b.floors; k++) o.wall.fbox(F, 0, F.L, 0, 0.04, floorBase(b, k) - 0.14, floorBase(b, k) + 0.02, st.accent, 61);
    const depth = st.recess;
    for (let k = 0; k < b.floors; k++) {
      const h0 = floorBase(b, k), h1 = floorTop(b, k);
      for (let j = 0; j < nb; j++) {
        const u0 = m + j * bw, u1 = u0 + bw, cu = (u0 + u1) / 2;
        if (k === 0) {
          const e = g[j], lo = st.wallLo;
          if (e === 'G') { // parking bay behind a gate
            const w = Math.min(bw - 0.5, 2.9), a = cu - w / 2, c = cu + w / 2, t = Math.min(h1 - 0.5, 2.35), dp = 2.6;
            cellWall(o, F, u0, u1, h0, h1, a, c, 0, t, st.wall, lo);
            const dk = mulRGB(st.wall, 0.34), a0 = P(a, 0), a1 = P(a, -dp), c0 = P(c, 0), c1 = P(c, -dp);
            o.wall.wall(a0[0], a0[1], a1[0], a1[1], 0, t, mulRGB(st.wall, 0.5), undefined, dk);
            o.wall.wall(c1[0], c1[1], c0[0], c0[1], 0, t, mulRGB(st.wall, 0.5), undefined, dk);
            o.wall.wall(a1[0], a1[1], c1[0], c1[1], 0, t, mulRGB(dk, 0.7));
            o.wall.quad(a1[0], a1[1], t, c1[0], c1[1], t, c0[0], c0[1], t, a0[0], a0[1], t, mulRGB(dk, 0.8));
            o.wall.quad(a0[0], a0[1], 0.012, c0[0], c0[1], 0.012, c1[0], c1[1], 0.012, a1[0], a1[1], 0.012, rgb('#6e6a64'));
            // gate: sheet lower half, bars above
            const gc = st.gate, gw = -0.06;
            o.paint.fquad(F, a + 0.03, c - 0.03, gw, 0.06, 1.05, gc);
            o.paint.fquad(F, a + 0.03, c - 0.03, gw, 1.05, 1.11, mulRGB(gc, 1.5)); o.paint.fquad(F, a + 0.03, c - 0.03, gw, t - 0.2, t - 0.14, gc);
            for (let u = a + 0.03; u < c - 0.03; u += 0.115) o.paint.fquad(F, u, u + 0.022, gw, 1.11, t - 0.2, gc);
            o.paint.fquad(F, cu - 0.02, cu + 0.02, gw + 0.005, 0.06, t - 0.14, mulRGB(gc, 1.4));
          } else if (e === 'D') { // entrance door, a step and a small canopy
            const w = inst ? 1.8 : 1.0, a = cu - w / 2, c = cu + w / 2, s = b.plinth, t = s + 2.1;
            cellWall(o, F, u0, u1, h0, h1, a, c, s, t, st.wall, lo);
            opening(o, F, st, a, c, s, t, 0.14);
            const dc = rgb(pick(r, ['#5b3a24', '#6e4a2c', '#3f2a1c', '#7a5636', '#4a3020']));
            o.paint.fquad(F, a, c, -0.14, s, t, dc);
            o.paint.fquad(F, a + 0.12, c - 0.12, -0.132, s + 0.2, s + 0.95, mulRGB(dc, 0.8)); o.paint.fquad(F, a + 0.12, c - 0.12, -0.132, s + 1.1, t - 0.18, mulRGB(dc, 0.8));
            o.paint.fbox(F, c - 0.2, c - 0.16, -0.13, -0.09, s + 1.0, s + 1.12, rgb('#c9b27a'), 61);
            if (s > 0.1) o.wall.fbox(F, a - 0.15, c + 0.15, 0, 0.32, 0, s, rgb('#8d8880'), 61);
            if (s > 0.3) o.wall.fbox(F, a - 0.15, c + 0.15, 0.32, 0.62, 0, s / 2, rgb('#8d8880'), 61);
            o.wall.fbox(F, a - 0.3, c + 0.3, 0, 0.55, t + 0.12, t + 0.2, st.slab, 61);
          } else if (e === 'H') { // shop: rolling shutter + sign band
            const a = u0 + 0.18, c = u1 - 0.18, s = 0.08, t = Math.min(h1 - 0.75, 2.6);
            cellWall(o, F, u0, u1, h0, h1, a, c, s, t, st.wall, lo);
            opening(o, F, st, a, c, s, t, 0.1);
            o.facade.fquad(F, a, c, -0.1, s, t, mulRGB(st.shutter, 0.85 + r() * 0.3), tileUV(T.SHUTTER2));
            o.paint.fbox(F, a - 0.05, c + 0.05, 0.02, 0.09, t + 0.12, Math.min(h1 - 0.08, t + 0.72), rgb(pick(r, SIGNS)), 61);
            o.wall.fbox(F, u0, u1, 0, 0.7, h1 - 0.1, h1 - 0.02, st.slab, 61);
          } else { // ground-floor window with grille
            const w = Math.min(st.winW, bw - 0.6), a = cu - w / 2, c = cu + w / 2, s = b.plinth + 0.95, t = s + st.winH;
            cellWall(o, F, u0, u1, h0, h1, a, c, s, t, st.wall, lo);
            opening(o, F, st, a, c, s, t, depth); glazing(o, F, st, r, a, c, s, t, depth); grille(o, F, a, c, s, t, rgb('#2a2c30'));
            if (st.chajja) o.wall.fbox(F, a - 0.2, c + 0.2, 0, st.chajja, t + 0.08, t + 0.16, st.slab, 61);
            o.wall.fbox(F, a - 0.06, c + 0.06, 0, 0.06, s - 0.07, s, st.accent, 61);
          }
          // plinth band
          if (e !== 'G' && e !== 'H' && b.plinth > 0.05) o.wall.fbox(F, u0, u1, 0, 0.025, 0, b.plinth, st.plinth, 61);
          continue;
        }
        const e = cols[j];
        if (e === 'B') { // balcony door (+ side light)
          const w = Math.min(bw - 0.7, 1.0 + (b.seed % 3) * 0.3), a = cu - w / 2, c = cu + w / 2, s = h0 + 0.03, t = s + 2.1;
          cellWall(o, F, u0, u1, h0, h1, a, c, s, t, st.wall);
          opening(o, F, st, a, c, s, t, depth); glazing(o, F, st, r, a, c, s, t, depth, true);
        } else if (e === 'S') { // stair core: tall slit window / jali
          const w = 0.7, a = cu - w / 2, c = cu + w / 2, s = h0 + 0.5, t = h1 - 0.45;
          cellWall(o, F, u0, u1, h0, h1, a, c, s, t, st.wall);
          opening(o, F, st, a, c, s, t, depth); glazing(o, F, st, r, a, c, s, t, depth);
          for (let h = s + 0.3; h < t - 0.1; h += 0.3) o.paint.fquad(F, a, c, -depth + 0.03, h - 0.02, h + 0.02, st.trim);
        } else if (e === 'X') {
          o.wall.fquad(F, u0, u1, 0, h0, h1, st.wall);
        } else {
          const w = Math.min(inst ? 2.2 : st.winW, bw - 0.6), a = cu - w / 2, c = cu + w / 2, s = h0 + 0.92, t = s + st.winH;
          cellWall(o, F, u0, u1, h0, h1, a, c, s, t, st.wall);
          opening(o, F, st, a, c, s, t, depth); glazing(o, F, st, r, a, c, s, t, depth);
          if (st.grille) grille(o, F, a, c, s, t, r() < 0.5 ? rgb('#2a2c30') : st.trim);
          if (st.chajja) o.wall.fbox(F, a - 0.2, c + 0.2, 0, st.chajja, t + 0.08, t + 0.16, st.slab, 61);
          o.wall.fbox(F, a - 0.06, c + 0.06, 0, 0.06, s - 0.07, s, st.accent, 61);
        }
      }
      // balcony over the 'B' run
      if (k > 0) {
        const j0 = cols.indexOf('B');
        if (j0 >= 0) {
          let j1 = j0; while (j1 + 1 < nb && cols[j1 + 1] === 'B') j1++;
          const ua = m + j0 * bw + 0.06, ub = m + (j1 + 1) * bw - 0.06, d = 0.85 + (b.seed % 5) * 0.08;
          o.wall.fbox(F, ua, ub, 0, d, h0 - 0.13, h0 + 0.02, st.slab, 61);
          const A = P(ua, 0), B = P(ua, d), C = P(ub, d), D = P(ub, 0);
          railing(o, A[0], A[1], B[0], B[1], h0 + 0.02, st, st.railing);
          railing(o, B[0], B[1], C[0], C[1], h0 + 0.02, st, st.railing);
          railing(o, C[0], C[1], D[0], D[1], h0 + 0.02, st, st.railing);
          if (k === b.floors - 1 && st.chajja) o.wall.fbox(F, ua - 0.1, ub + 0.1, 0, d + 0.15, h1 - 0.12, h1 - 0.02, st.slab, 61);
        }
      }
    }
  }
  roof(b, o, st, r, true);
}

// ------------------------------------------------------------------ public builders
const newOut = (baseY: number): BldOut => ({ wall: new GeoWriter(baseY), facade: new GeoWriter(baseY), glass: new GeoWriter(baseY), paint: new GeoWriter(baseY) });

/** Near ring (real geometry) → one BldOut; mid ring (atlas) → four quadrant BldOuts (for frustum culling). */
export function buildNeighbourhood(baseY: number): { near: BldOut; mid: BldOut[] } {
  const near = newOut(baseY), mid = [newOut(baseY), newOut(baseY), newOut(baseY), newOut(baseY)];
  for (const b of nearBuildings()) {
    const st = styleOf(b);
    if (b.dist < R_LOD0) lod0(b, near, st);
    else lod1(b, mid[(b.cx > HOUSE.cx ? 1 : 0) + (b.cy > HOUSE.cy ? 2 : 0)], st);
  }
  return { near, mid };
}

/** Far ring: simple masses (walls + roof + the odd head-room), desaturated so they sit back in the haze. */
export function buildFarRing(baseY: number): GeoWriter[] {
  const out = [new GeoWriter(baseY), new GeoWriter(baseY), new GeoWriter(baseY), new GeoWriter(baseY)];
  const haze = rgb('#b9bcc0');
  for (const f of ctx.far) {
    const [cx, cy, w, d, deg, floors] = f;
    const r = mulberry32((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0);
    const o = out[(cx > HOUSE.cx ? 1 : 0) + (cy > HOUSE.cy ? 2 : 0)];
    const ang = (deg * Math.PI) / 180, h = floors * (3 + r() * 0.2) + 1.1;
    const wc = mixRGB(rgb(pick(r, WALLS), 0.82 + r() * 0.14), haze, 0.3), rc = mixRGB(rgb(pick(r, ROOFS)), haze, 0.3);
    o.box(cx, cy, 0, w, d, h, ang, mulRGB(wc, 0.8), 15, wc);
    o.box(cx, cy, h - 1, w, d, 0.02, ang, rc, 16);
    if (w > 6 && d > 6 && r() < 0.7) {
      const ox = (r() - 0.5) * (w - 4), oy = (r() - 0.5) * (d - 4);
      o.box(cx + Math.cos(ang) * ox - Math.sin(ang) * oy, cy + Math.sin(ang) * ox + Math.cos(ang) * oy, h - 1, 2.6, 3.1, 2.4, ang, wc, 31);
      if (r() < 0.7) o.cyl(cx + Math.cos(ang) * ox - Math.sin(ang) * oy, cy + Math.sin(ang) * ox + Math.cos(ang) * oy, h + 1.4, h + 2.6, 0.62, 0.62, 5, rgb('#25272a'), rgb('#33363a'));
    }
  }
  return out;
}
