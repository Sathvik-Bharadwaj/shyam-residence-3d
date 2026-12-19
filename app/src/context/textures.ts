// Runtime-generated textures for the neighbourhood (browser only): facade atlas (+ roughness), foliage cards and the
// ground classification mask (signed distance to carriageway edges, distance to buildings, green areas, variation).
import * as THREE from 'three';
import { ctx, HOUSE, nearBuildings } from './data';
import { ATLAS_N, T } from './buildings';
import { mulberry32 } from './writer';

// ================================================================== facade atlas
const TILE = 256, S = TILE / 3; // 3 m × 3 m per tile → 85 px per metre

interface Pen {
  /** rect in tile metres, y measured up from the tile's bottom edge */
  r(x: number, y: number, w: number, h: number, color: string, rough?: number): void;
  /** vertical gradient rect (top colour → bottom colour) */
  g(x: number, y: number, w: number, h: number, top: string, bottom: string, rough?: number): void;
  c: CanvasRenderingContext2D; rc: CanvasRenderingContext2D; rnd: () => number;
}

function glass(p: Pen, x: number, y: number, w: number, h: number, curtain = 0) {
  p.g(x, y, w, h, '#1d262e', '#33414b', 0.1);
  const { c } = p;
  c.save(); c.beginPath(); c.rect(x * S, TILE - (y + h) * S, w * S, h * S); c.clip();
  // soft sky reflection streak
  const gr = c.createLinearGradient(x * S, TILE - (y + h) * S, (x + w) * S, TILE - y * S);
  gr.addColorStop(0, 'rgba(160,185,205,0.28)'); gr.addColorStop(0.45, 'rgba(160,185,205,0.05)'); gr.addColorStop(1, 'rgba(160,185,205,0.16)');
  c.fillStyle = gr; c.fillRect(x * S, TILE - (y + h) * S, w * S, h * S);
  if (curtain > 0) { c.fillStyle = `rgba(214,204,182,${0.5 * curtain})`; c.fillRect(x * S, TILE - (y + h) * S, w * S * 0.42, h * S); }
  c.restore();
}
function frame(p: Pen, x: number, y: number, w: number, h: number, col: string, panes = 2, fw = 0.05) {
  p.r(x, y, w, fw, col, 0.6); p.r(x, y + h - fw, w, fw, col, 0.6); p.r(x, y, fw, h, col, 0.6); p.r(x + w - fw, y, fw, h, col, 0.6);
  for (let i = 1; i < panes; i++) p.r(x + (w * i) / panes - fw / 2, y, fw, h, col, 0.6);
}
function grilleLines(p: Pen, x: number, y: number, w: number, h: number, col = 'rgba(30,32,36,0.85)') {
  for (let yy = y + 0.14; yy < y + h - 0.04; yy += 0.15) p.r(x, yy, w, 0.022, col, 0.6);
  const n = Math.max(1, Math.round(w / 0.5)); for (let i = 1; i < n; i++) p.r(x + (w * i) / n - 0.011, y, 0.022, h, col, 0.6);
}
function shadowBelow(p: Pen, x: number, y: number, w: number, depth: number, strength = 0.4) {
  const { c } = p; const gr = c.createLinearGradient(0, TILE - y * S, 0, TILE - (y - depth) * S);
  gr.addColorStop(0, `rgba(20,22,28,${strength})`); gr.addColorStop(1, 'rgba(20,22,28,0)');
  c.fillStyle = gr; c.fillRect(x * S, TILE - y * S, w * S, depth * S);
}
function streaks(p: Pen, x: number, y: number, w: number, len: number, a = 0.1) {
  const { c, rnd } = p;
  for (let i = 0; i < 7; i++) {
    const sx = x + rnd() * w, l = len * (0.4 + rnd() * 0.6), sw = 0.02 + rnd() * 0.05;
    const gr = c.createLinearGradient(0, TILE - y * S, 0, TILE - (y - l) * S);
    gr.addColorStop(0, `rgba(60,55,48,${a * (0.5 + rnd() * 0.8)})`); gr.addColorStop(1, 'rgba(60,55,48,0)');
    c.fillStyle = gr; c.fillRect(sx * S, TILE - y * S, sw * S, l * S);
  }
}
function chajja(p: Pen, x: number, y: number, w: number) {
  p.r(x - 0.2, y, w + 0.4, 0.09, '#f6f6f6', 0.9); p.r(x - 0.2, y - 0.015, w + 0.4, 0.02, '#9c9c9c', 0.9);
  shadowBelow(p, x - 0.2, y - 0.015, w + 0.4, 0.42, 0.42);
}
function windowAt(p: Pen, x: number, y: number, w: number, h: number, o: { grille?: boolean; frame?: string; panes?: number; curtain?: number; chajja?: boolean } = {}) {
  p.r(x - 0.03, y - 0.03, w + 0.06, h + 0.06, '#8d8d8d', 0.9); // reveal shadow line
  glass(p, x, y, w, h, o.curtain ?? 0);
  frame(p, x, y, w, h, o.frame ?? '#f4f4f0', o.panes ?? 2);
  shadowBelow(p, x, y + h, w, 0.16, 0.5);
  if (o.grille) grilleLines(p, x, y, w, h);
  p.r(x - 0.07, y - 0.09, w + 0.14, 0.07, '#dcdcdc', 0.9);
  shadowBelow(p, x - 0.07, y - 0.09, w + 0.14, 0.1, 0.25);
  streaks(p, x - 0.05, y - 0.1, w + 0.1, 0.7);
  if (o.chajja !== false) chajja(p, x, y + h + 0.1, w);
}
function slats(p: Pen, x: number, y: number, w: number, h: number) {
  p.r(x, y, w, h, '#d9d9d9', 0.5);
  for (let yy = y; yy < y + h; yy += 0.075) { p.r(x, yy, w, 0.02, '#a9a9a9', 0.55); p.r(x, yy + 0.02, w, 0.012, '#f2f2f2', 0.45); }
  p.r(x, y, w, 0.1, '#bdbdbd', 0.5);
  p.r(x + w / 2 - 0.08, y + 0.02, 0.16, 0.07, '#6c6c6c', 0.4);
  const { c } = p; const gr = c.createLinearGradient(0, TILE - (y + h) * S, 0, TILE - y * S);
  gr.addColorStop(0, 'rgba(30,30,30,0.28)'); gr.addColorStop(0.25, 'rgba(30,30,30,0)'); gr.addColorStop(0.8, 'rgba(70,60,45,0)'); gr.addColorStop(1, 'rgba(70,60,45,0.3)');
  c.fillStyle = gr; c.fillRect(x * S, TILE - (y + h) * S, w * S, h * S);
}
function door(p: Pen, x: number, y: number, w: number, h: number, col = '#6b4a30') {
  p.r(x - 0.06, y, w + 0.12, h + 0.06, '#cfcfcf', 0.8);
  p.r(x, y, w, h, col, 0.55);
  p.r(x + 0.1, y + 0.15, w - 0.2, h * 0.38, 'rgba(0,0,0,0.16)', 0.55); p.r(x + 0.1, y + h * 0.52, w - 0.2, h * 0.4, 'rgba(0,0,0,0.16)', 0.55);
  shadowBelow(p, x, y + h, w, 0.12, 0.5);
}

const TILES: Record<number, (p: Pen) => void> = {
  [T.BLANK]: (p) => { streaks(p, 0, 3, 3, 1.4, 0.05); },
  [T.WINDOW]: (p) => windowAt(p, 0.85, 0.92, 1.3, 1.3, { grille: true }),
  [T.WIDE]: (p) => windowAt(p, 0.55, 0.92, 1.9, 1.3, { panes: 3, curtain: 1 }),
  [T.BALCONY]: (p) => { // door + side window (a real projecting slab/parapet is added as geometry)
    p.r(0.42, 0.02, 1.06, 2.16, '#8d8d8d', 0.9); glass(p, 0.45, 0.04, 1.0, 2.1, 0.6); frame(p, 0.45, 0.04, 1.0, 2.1, '#f4f4f0', 2, 0.06);
    windowAt(p, 1.75, 0.95, 0.9, 1.19, { chajja: false });
    chajja(p, 0.45, 2.3, 2.2);
  },
  [T.VENT]: (p) => { windowAt(p, 1.1, 1.85, 0.7, 0.5, { panes: 1, chajja: false }); p.r(2.3, 0, 0.09, 3, '#b9b9b9', 0.7); p.r(2.39, 0, 0.03, 3, 'rgba(0,0,0,0.25)', 0.9); },
  [T.WINDOW_AC]: (p) => {
    windowAt(p, 0.6, 0.92, 1.25, 1.3, { curtain: 0.8 });
    p.r(2.1, 0.5, 0.75, 0.55, '#e6e6e6', 0.5); p.r(2.16, 0.56, 0.45, 0.43, '#9a9a9a', 0.5); shadowBelow(p, 2.1, 0.5, 0.75, 0.14, 0.4);
    p.r(2.44, 1.05, 0.03, 0.6, '#8a8a8a', 0.7);
  },
  [T.TWIN]: (p) => { windowAt(p, 0.45, 0.92, 0.85, 1.35, { panes: 1, grille: true }); windowAt(p, 1.7, 0.92, 0.85, 1.35, { panes: 1, grille: true }); },
  [T.MODERN]: (p) => { p.r(0.27, 0.57, 2.46, 1.96, '#8d8d8d', 0.9); glass(p, 0.3, 0.6, 2.4, 1.9, 0.5); frame(p, 0.3, 0.6, 2.4, 1.9, '#33363a', 3, 0.06); p.r(0.3, 1.1, 2.4, 0.05, '#33363a', 0.6); shadowBelow(p, 0.3, 2.5, 2.4, 0.2, 0.5); },
  [T.SHUTTER]: (p) => { // shop bay: shutter between piers, sign band above
    p.r(0.2, 0.06, 2.6, 2.48, '#7d7d7d', 0.9); slats(p, 0.24, 0.08, 2.52, 2.44); shadowBelow(p, 0.24, 2.52, 2.52, 0.3, 0.5);
    p.r(0.15, 2.62, 2.7, 0.3, '#b4b9c2', 0.6); p.r(0.15, 2.6, 2.7, 0.025, 'rgba(0,0,0,0.3)', 0.9);
    p.r(0, 0, 3, 0.07, '#a8a8a8', 0.9);
  },
  [T.GATE]: (p) => { // parking bay
    p.g(0.25, 0, 2.5, 2.3, '#191a1c', '#3a3936', 0.9);
    p.r(0.3, 0.06, 2.4, 1.0, '#3a3d42', 0.5); p.r(0.3, 1.06, 2.4, 0.05, '#5a5e64', 0.5);
    for (let x = 0.3; x < 2.7; x += 0.115) p.r(x, 1.11, 0.022, 1.0, '#3a3d42', 0.5);
    p.r(0.3, 2.1, 2.4, 0.05, '#3a3d42', 0.5); p.r(1.48, 0.06, 0.04, 2.1, '#5a5e64', 0.5);
    shadowBelow(p, 0.25, 2.3, 2.5, 0.01, 0.3); streaks(p, 0, 3, 3, 0.5, 0.05);
  },
  [T.DOOR]: (p) => { door(p, 0.4, 0.3, 0.95, 2.05); p.r(0.25, 0, 1.25, 0.3, '#b3b3b3', 0.9); windowAt(p, 1.75, 1.2, 0.95, 1.15, { grille: true, panes: 1 }); p.r(0, 0, 3, 0.3, 'rgba(60,56,50,0.16)', 0.9); },
  [T.SHOPFRONT]: (p) => {
    p.g(0.2, 0.06, 2.6, 2.46, '#22262b', '#4a4640', 0.25);
    frame(p, 0.2, 0.06, 2.6, 2.46, '#c9c9c9', 3, 0.05); p.r(0.2, 0.06, 2.6, 0.35, '#8f9296', 0.6);
    p.r(0.15, 2.62, 2.7, 0.3, '#c2b9a6', 0.6); shadowBelow(p, 0.2, 2.52, 2.6, 0.3, 0.5);
  },
  [T.JALI]: (p) => {
    p.r(1.12, 0.37, 0.76, 2.26, '#8d8d8d', 0.9); glass(p, 1.15, 0.4, 0.7, 2.2);
    for (let y = 0.4; y < 2.6; y += 0.22) p.r(1.15, y, 0.7, 0.07, '#ececec', 0.9);
    p.r(1.47, 0.4, 0.06, 2.2, '#ececec', 0.9); streaks(p, 1.1, 0.38, 0.8, 0.5);
  },
  [T.BALCONY_RAIL]: (p) => { // door + window seen through a metal railing
    p.r(0.42, 0.02, 1.06, 2.16, '#8d8d8d', 0.9); glass(p, 0.45, 0.04, 1.0, 2.1, 0.4); frame(p, 0.45, 0.04, 1.0, 2.1, '#5a4030', 2, 0.06);
    windowAt(p, 1.75, 0.95, 0.9, 1.19, { chajja: false, frame: '#5a4030' });
    chajja(p, 0.45, 2.3, 2.2);
    p.r(0, 0.96, 3, 0.05, '#3a3c40', 0.4); p.r(0, 0.08, 3, 0.03, '#3a3c40', 0.4);
    for (let x = 0.03; x < 3; x += 0.13) p.r(x, 0.08, 0.02, 0.9, 'rgba(50,52,56,0.9)', 0.4);
  },
  [T.PIPE]: (p) => { p.r(1.9, 0, 0.1, 3, '#c4c4c4', 0.7); p.r(2.0, 0, 0.035, 3, 'rgba(0,0,0,0.22)', 0.9); p.r(1.88, 1.4, 0.14, 0.05, '#9a9a9a', 0.7); streaks(p, 0, 3, 3, 1.2, 0.06); },
  [T.SHUTTER2]: (p) => slats(p, 0, 0, 3, 3), // full-bleed slats (used on real recessed openings)
};

export function makeFacadeAtlas(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const N = ATLAS_N * TILE;
  const cv = document.createElement('canvas'), rv = document.createElement('canvas');
  cv.width = cv.height = rv.width = rv.height = N;
  const c = cv.getContext('2d')!, rc = rv.getContext('2d')!;
  const rnd = mulberry32(1234);
  c.fillStyle = '#ececec'; c.fillRect(0, 0, N, N);
  rc.fillStyle = 'rgb(236,236,236)'; rc.fillRect(0, 0, N, N);
  // plaster mottling
  for (let i = 0; i < 900; i++) {
    const x = rnd() * N, y = rnd() * N, r = 12 + rnd() * 50, a = 0.012 + rnd() * 0.022;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() < 0.6; g.addColorStop(0, dark ? `rgba(70,64,54,${a})` : `rgba(255,255,255,${a * 1.6})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < ATLAS_N * ATLAS_N; i++) {
    const ox = (i % ATLAS_N) * TILE, oy = Math.floor(i / ATLAS_N) * TILE;
    c.save(); rc.save();
    c.beginPath(); c.rect(ox, oy, TILE, TILE); c.clip(); c.translate(ox, oy);
    rc.beginPath(); rc.rect(ox, oy, TILE, TILE); rc.clip(); rc.translate(ox, oy);
    const pen: Pen = {
      c, rc, rnd,
      r(x, y, w, h, color, rough) {
        c.fillStyle = color; c.fillRect(x * S, TILE - (y + h) * S, w * S, h * S);
        if (rough !== undefined) { const v = Math.round(rough * 255); rc.fillStyle = `rgb(${v},${v},${v})`; rc.fillRect(x * S, TILE - (y + h) * S, w * S, h * S); }
      },
      g(x, y, w, h, top, bottom, rough) {
        const gr = c.createLinearGradient(0, TILE - (y + h) * S, 0, TILE - y * S); gr.addColorStop(0, top); gr.addColorStop(1, bottom);
        c.fillStyle = gr; c.fillRect(x * S, TILE - (y + h) * S, w * S, h * S);
        if (rough !== undefined) { const v = Math.round(rough * 255); rc.fillStyle = `rgb(${v},${v},${v})`; rc.fillRect(x * S, TILE - (y + h) * S, w * S, h * S); }
      },
    };
    TILES[i]?.(pen);
    c.restore(); rc.restore();
  }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const rough = new THREE.CanvasTexture(rv); rough.anisotropy = 4;
  return { map, rough };
}

// ================================================================== foliage cards (2 × 2 atlas, RGBA)
// 0 broadleaf cluster · 1 fine feathery cluster · 2 palm frond · 3 loose broadleaf spray
export function makeLeafAtlas(): THREE.DataTexture {
  const N = 512, H = N / 2;
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d')!;
  const rnd = mulberry32(77);
  const leaf = (x: number, y: number, len: number, wid: number, ang: number, col: string) => {
    c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col;
    c.beginPath(); c.moveTo(-len / 2, 0); c.quadraticCurveTo(0, -wid, len / 2, 0); c.quadraticCurveTo(0, wid, -len / 2, 0); c.fill();
    c.strokeStyle = 'rgba(255,255,220,0.12)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(-len / 2, 0); c.lineTo(len / 2, 0); c.stroke();
    c.restore();
  };
  const greens = ['#24401c', '#2d4d22', '#365a27', '#41692e', '#4d7833', '#5b873a', '#6a9644'];
  const cluster = (ox: number, oy: number, count: number, len: number, wid: number, spread: number) => {
    c.save(); c.beginPath(); c.rect(ox, oy, H, H); c.clip();
    for (let i = 0; i < count; i++) {
      // darker leaves first (inside), lighter on top
      const t = i / count, a = rnd() * Math.PI * 2, rr = Math.pow(rnd(), 0.65) * spread * (0.75 + 0.25 * Math.sin(a * 3 + 1) ** 2);
      const x = ox + H / 2 + Math.cos(a) * rr, y = oy + H / 2 + Math.sin(a) * rr;
      leaf(x, y, len * (0.7 + rnd() * 0.6), wid * (0.7 + rnd() * 0.5), rnd() * Math.PI * 2, greens[Math.min(greens.length - 1, Math.floor(t * 4.5 + rnd() * 2.5))]);
    }
    c.restore();
  };
  cluster(0, 0, 420, 34, 9, 108);
  cluster(H, 0, 900, 15, 3.4, 106);
  cluster(H, H, 210, 36, 9, 104);
  // palm frond: rachis along +x with leaflets either side (tile 2 = lower-left)
  c.save(); c.beginPath(); c.rect(0, H, H, H); c.clip();
  c.strokeStyle = '#6d7a3a'; c.lineWidth = 4; c.beginPath(); c.moveTo(4, H + H / 2); c.lineTo(H - 6, H + H / 2); c.stroke();
  for (let i = 0; i < 64; i++) {
    const t = i / 63, x = 8 + t * (H - 20), ll = (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08))) * H * 0.46;
    for (const s of [-1, 1]) {
      const ang = s * (1.05 + rnd() * 0.25) - 0.25 * s * t;
      c.strokeStyle = greens[2 + Math.floor(rnd() * 4)]; c.lineWidth = 3.2;
      c.beginPath(); c.moveTo(x, H + H / 2); c.lineTo(x + Math.cos(ang) * ll * 0.45 + 6, H + H / 2 + Math.sin(ang) * ll); c.stroke();
    }
  }
  c.restore();
  const img = c.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 110) { d[i] = 52; d[i + 1] = 84; d[i + 2] = 38; d[i + 3] = 0; } else d[i + 3] = 255; }
  const tex = new THREE.DataTexture(new Uint8Array(d.buffer), N, N, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

// ================================================================== ground mask
export const MASK_SIZE = 512;   // metres covered (square, centred on the house)
const MASK_N = 1024;

/** 1-D squared Euclidean distance transform (Felzenszwalb & Huttenlocher). */
function edt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s: number;
    do { const p = v[k]; s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
}
/** distance (pixels) from every cell to the nearest cell where inside[i] != 0 */
function edt(inside: Uint8Array, N: number): Float32Array {
  const out = new Float32Array(N * N), f = new Float32Array(N), d = new Float32Array(N), v = new Int32Array(N), z = new Float32Array(N + 1);
  for (let i = 0; i < N * N; i++) out[i] = inside[i] ? 0 : 1e12;
  for (let x = 0; x < N; x++) { for (let y = 0; y < N; y++) f[y] = out[y * N + x]; edt1d(f, N, d, v, z); for (let y = 0; y < N; y++) out[y * N + x] = d[y]; }
  for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) f[x] = out[y * N + x]; edt1d(f, N, d, v, z); for (let x = 0; x < N; x++) out[y * N + x] = Math.sqrt(d[x]); }
  return out;
}

/** RGBA half-float: R = signed distance (m) to the carriageway edge, G = green weight, B = distance (m) to buildings (≤ 6), A = low-frequency variation. */
export function makeGroundMask(): THREE.DataTexture {
  const N = MASK_N, px = N / MASK_SIZE; // px per metre
  const X = (x: number) => (x - HOUSE.cx + MASK_SIZE / 2) * px, Y = (y: number) => (MASK_SIZE / 2 - (y - HOUSE.cy)) * px; // row 0 = north
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  const grab = (): Uint8Array => { const d = c.getImageData(0, 0, N, N).data, o = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) o[i] = d[i * 4] > 127 ? 1 : 0; return o; };
  // --- carriageways: exact distance to the stroked centrelines (union of capsules), accelerated with a coarse grid
  const CELLM = 16, GC = Math.ceil(MASK_SIZE / CELLM), RANGE = 6.5;
  const cells: number[][] = Array.from({ length: GC * GC }, () => []);
  const segs: number[] = []; // ax, ay, bx, by, halfWidth
  const x0m = HOUSE.cx - MASK_SIZE / 2, y0m = HOUSE.cy - MASK_SIZE / 2;
  for (const r of ctx.roads) {
    if (r.c === 4) continue;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const id = segs.length / 5; segs.push(r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], r.w / 2);
      const pad = r.w / 2 + RANGE;
      const cx0 = Math.max(0, Math.floor((Math.min(r.p[i], r.p[i + 2]) - pad - x0m) / CELLM)), cx1 = Math.min(GC - 1, Math.floor((Math.max(r.p[i], r.p[i + 2]) + pad - x0m) / CELLM));
      const cy0 = Math.max(0, Math.floor((Math.min(r.p[i + 1], r.p[i + 3]) - pad - y0m) / CELLM)), cy1 = Math.min(GC - 1, Math.floor((Math.max(r.p[i + 1], r.p[i + 3]) + pad - y0m) / CELLM));
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) cells[cy * GC + cx].push(id);
    }
  }
  const roadSD = new Float32Array(N * N);
  for (let row = 0; row < N; row++) {
    const ym = HOUSE.cy + MASK_SIZE / 2 - (row + 0.5) / px, cy = Math.min(GC - 1, Math.max(0, Math.floor((ym - y0m) / CELLM)));
    for (let col = 0; col < N; col++) {
      const xm = x0m + (col + 0.5) / px, list = cells[cy * GC + Math.min(GC - 1, Math.floor((xm - x0m) / CELLM))];
      let best = 6;
      for (let k = 0; k < list.length; k++) {
        const o = list[k] * 5, ax = segs[o], ay = segs[o + 1], dx = segs[o + 2] - ax, dy = segs[o + 3] - ay, l2 = dx * dx + dy * dy;
        let t = l2 ? ((xm - ax) * dx + (ym - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(xm - ax - dx * t, ym - ay - dy * t) - segs[o + 4];
        if (d < best) best = d;
      }
      roadSD[row * N + col] = best;
    }
  }
  // --- buildings (+ the house)
  c.fillStyle = '#000'; c.fillRect(0, 0, N, N); c.fillStyle = '#fff';
  const poly = (p: readonly (readonly [number, number])[]) => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(X(q[0]), Y(q[1])) : c.moveTo(X(q[0]), Y(q[1])))); c.closePath(); c.fill(); };
  for (const b of nearBuildings()) poly(b.p);
  poly([[HOUSE.x0, HOUSE.y0], [HOUSE.x1, HOUSE.y0], [HOUSE.x1, HOUSE.y1], [HOUSE.x0, HOUSE.y1]]);
  const dB = edt(grab(), N);
  // --- greens (soft edge)
  c.fillStyle = '#000'; c.fillRect(0, 0, N, N); c.fillStyle = '#fff'; c.filter = 'blur(2px)';
  for (const g of ctx.greens) { const p: [number, number][] = []; for (let i = 0; i < g.p.length; i += 2) p.push([g.p[i], g.p[i + 1]]); poly(p); }
  c.filter = 'none';
  const gd = c.getImageData(0, 0, N, N).data;
  // --- low-frequency variation (value noise, 3 octaves)
  const rnd = mulberry32(555), G = 96, lat = new Float32Array(G * G); for (let i = 0; i < G * G; i++) lat[i] = rnd();
  const vn = (x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); const a = lat[(yi % G) * G + (xi % G)], b = lat[(yi % G) * G + ((xi + 1) % G)], d = lat[((yi + 1) % G) * G + (xi % G)], e = lat[((yi + 1) % G) * G + ((xi + 1) % G)]; return a + (b - a) * sx + (d - a) * sy + (a - b - d + e) * sx * sy; };
  const out = new Uint16Array(N * N * 4), hf = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    out[i * 4] = hf(roadSD[i]);                          // metres, negative on asphalt
    out[i * 4 + 1] = hf(gd[i * 4] / 255);
    out[i * 4 + 2] = hf(Math.min(6, dB[i] / px));        // metres to the nearest building
    out[i * 4 + 3] = hf(0.55 * vn(x / 37, y / 37) + 0.3 * vn(x / 11 + 9, y / 11 + 5) + 0.15 * vn(x / 4 + 3, y / 4 + 7));
  }
  const tex = new THREE.DataTexture(out, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  return tex;
}
