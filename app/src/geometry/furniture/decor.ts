// Soft furnishings & fittings: rugs, curtains, blinds, wall art, clocks, ceiling fans, lights, AC units, the pooja mandir.
// Wall-mounted pieces have their BACK (+y) on the wall; mount height comes from item.z (in). Ceiling pieces take item.h = ceiling height (in).
import * as THREE from 'three';
import { Kit, IN, flag, num, str, wood } from './kit';

const HALF = Math.PI / 2;
const RUGS: Record<string, [string, string]> = {
  grey: ['furn:rugGrey', 'furn:rugIvory'], beige: ['furn:rugBeige', 'furn:rugIvory'], ivory: ['furn:rugIvory', 'furn:rugBeige'],
  blue: ['furn:rugBlue', 'furn:rugIvory'], rust: ['furn:rugRust', 'furn:rugBeige'], jute: ['furn:jute', 'furn:jute'], charcoal: ['furn:rugCharcoal', 'furn:rugGrey'],
};

/** Area rug. variant 'rect' | 'round' | 'mat'; color = grey | beige | ivory | blue | rust | jute | charcoal. */
export function rug(k: Kit) {
  const { W, D, item: it } = k;
  const [a, b] = RUGS[str(it.color, 'beige')] ?? RUGS.beige;
  const t = 0.011;
  if (it.variant === 'round') {
    const r = Math.min(W, D) / 2;
    k.cyl(a, 0, 0, 0.001, r, t, 40);
    k.cyl(b, 0, 0, 0.001 + t, r * 0.86, 0.0012, 40);
    k.cyl(a, 0, 0, 0.001 + t + 0.0012, r * 0.8, 0.0012, 40);
    return;
  }
  k.rbox(a, 0, 0, 0.001, W, D, t, 0.005, 1);
  if (it.variant === 'mat') return;
  // inlaid border line + field
  const m = Math.min(0.14, Math.min(W, D) * 0.1);
  k.box(b, 0, 0, t + 0.001, W - 2 * m, D - 2 * m, 0.0012);
  k.box(a, 0, 0, t + 0.0022, W - 2 * m - 0.05, D - 2 * m - 0.05, 0.0012);
  // fringe on the short ends
  const alongX = W >= D;
  for (const s of [-1, 1]) {
    if (alongX) k.box('furn:rugFringe', s * (W / 2 + 0.018), 0, 0.001, 0.036, D - 0.01, 0.004);
    else k.box('furn:rugFringe', 0, s * (D / 2 + 0.018), 0.001, W - 0.01, 0.036, 0.004);
  }
}

/** pleated curtain panel between x0 and x1 hanging from z = top to z = bottom, centred on local y */
function drape(k: Kit, mat: string, x0: number, x1: number, y: number, top: number, bottom: number) {
  const w = x1 - x0, pleats = Math.max(2, Math.round(w / 0.085));
  const nx = pleats * 4, ny = 4;
  const pos: number[] = [], idx: number[] = [];
  const ph = k.rand(0, 6.28);
  for (let j = 0; j <= ny; j++) {
    const v = j / ny, amp = 0.022 + 0.022 * v, z = top - v * (top - bottom);
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const yy = y + amp * Math.sin(u * pleats * 2 * Math.PI + ph) + 0.008 * Math.sin(u * 7 + v * 3 + ph);
      pos.push(x0 + u * w + 0.01 * v * Math.sin(u * pleats * Math.PI + ph), z, -yy);
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.add(mat, g);
}

/** Curtains on a rod. W = rod length, h = rod height (in), drop = curtain length (in, default to the floor),
 *  open = 0…1 (1 = fully stacked at the sides), sheer (bool) adds a translucent inner layer across the whole width. */
export function curtain(k: Kit) {
  const { W, D, item: it } = k;
  const top = num(it.h, 90) * IN, len = it.drop ? num(it.drop, 80) * IN : top - 0.015;
  const bottom = top - len;
  const mat = str(it.color, 'furn:curtain');
  const wallY = D / 2, y = wallY - 0.09;
  k.rod('furn:black', [-W / 2 - 0.05, y, top], [W / 2 + 0.05, y, top], 0.011, 10);
  for (const s of [-1, 1]) {
    k.sphere('furn:black', s * (W / 2 + 0.06), y, top, 0.02, [1, 1, 1], 10);
    k.rod('furn:black', [s * (W / 2 - 0.02), wallY, top], [s * (W / 2 - 0.02), y, top], 0.007, 6);
  }
  const open = Math.min(1, Math.max(0, num(it.open, 0.72)));
  const stack = Math.max(0.2, (W / 2) * (1 - open));
  const side = str(it.side, 'both');
  if (side !== 'right') drape(k, mat, -W / 2, -W / 2 + (side === 'left' ? stack * 2 : stack), y, top - 0.02, bottom);
  if (side !== 'left') drape(k, mat, W / 2 - (side === 'right' ? stack * 2 : stack), W / 2, y, top - 0.02, bottom);
  if (flag(it.sheer)) drape(k, 'furn:sheer', -W / 2 + 0.03, W / 2 - 0.03, y + 0.045, top - 0.02, bottom);
}

/** Roller / roman blind inside or over a window. W = width, h = head height (in), drop = lowered length (in). */
export function blind(k: Kit) {
  const { W, D, item: it } = k;
  const top = num(it.h, 84) * IN, drop = num(it.drop, 18) * IN;
  const mat = str(it.color, 'furn:blind');
  const y = D / 2 - 0.04;
  k.rbox('furn:lacquerWhite', 0, y, top - 0.07, W, 0.07, 0.07, 0.012, 1);
  if (it.variant === 'roman') {
    k.box(mat, 0, y - 0.01, top - 0.07 - drop + 0.09, W - 0.02, 0.004, drop - 0.09);
    for (let i = 0; i < 3; i++) k.rbox(mat, 0, y - 0.012 - i * 0.004, top - 0.07 - drop + i * 0.022, W - 0.02, 0.03 + i * 0.006, 0.075 - i * 0.012, 0.012, 2);
  } else {
    k.box(mat, 0, y - 0.01, top - 0.07 - drop, W - 0.03, 0.003, drop);
    k.rbox('furn:lacquerWhite', 0, y - 0.01, top - 0.07 - drop - 0.022, W - 0.03, 0.014, 0.024, 0.005, 1);
    k.rod('furn:plasticWhite', [W / 2 - 0.025, y - 0.03, top - 0.07], [W / 2 - 0.025, y - 0.03, top - 0.07 - Math.max(drop, 0.9)], 0.002, 4);
  }
}

const ART = ['furn:artA', 'furn:artB', 'furn:artC', 'furn:artD', 'furn:artE'];
function frameAt(k: Kit, cx: number, W: number, H: number, frame: string, style: number) {
  const wallY = k.D / 2, fw = 0.018, depth = 0.028;
  k.rbox(frame, cx, wallY - depth / 2, 0, W, depth, H, 0.004, 1);
  const y0 = wallY - depth - 0.0006;
  k.box('furn:paper', cx, y0, fw, W - 2 * fw, 0.001, H - 2 * fw);
  const mat = Math.min(W, H) * 0.12, iw = W - 2 * fw - 2 * mat, ih = H - 2 * fw - 2 * mat, zb = fw + mat;
  const c = [...ART].sort(() => k.rng() - 0.5);
  let layer = 1;
  const rect = (m: string, x: number, z: number, w: number, h: number) => k.box(m, cx + x, y0 - 0.0008 * layer++, zb + z, w, 0.0006, h);
  const disc = (m: string, x: number, z: number, r: number, half = false) => {
    const g = new THREE.CylinderGeometry(r, r, 0.0006, 30, 1, false, half ? HALF : 0, half ? Math.PI : Math.PI * 2);
    g.rotateX(HALF);
    k.place(m, g, cx + x, y0 - 0.0008 * layer++, zb + z);
  };
  if (style === 0) { // arch + sun
    rect(c[0], -iw * 0.12, 0, iw * 0.46, ih * 0.42); disc(c[0], -iw * 0.12, ih * 0.42, iw * 0.23, true);
    disc(c[1], iw * 0.2, ih * 0.72, iw * 0.16);
    rect(c[2], iw * 0.18, 0, iw * 0.3, ih * 0.3);
  } else if (style === 1) { // stacked horizon bands
    rect(c[3], 0, 0, iw, ih * 0.3); rect(c[0], 0, ih * 0.3, iw, ih * 0.16); rect(c[2], 0, ih * 0.46, iw, ih * 0.1);
    disc(c[1], iw * 0.18, ih * 0.74, Math.min(iw, ih) * 0.14);
  } else if (style === 2) { // overlapping blocks
    rect(c[1], -iw * 0.16, ih * 0.3, iw * 0.5, ih * 0.6); rect(c[4], iw * 0.14, ih * 0.08, iw * 0.46, ih * 0.5); rect(c[0], -iw * 0.05, ih * 0.02, iw * 0.2, ih * 0.34);
  } else { // two half moons
    disc(c[2], 0, ih * 0.52, Math.min(iw, ih) * 0.3, true);
    disc(c[0], 0, ih * 0.2, Math.min(iw, ih) * 0.22); rect(c[3], 0, 0, iw * 0.7, ih * 0.06);
  }
}

/** Framed wall art. W = total width, h = height (in), count = frames side by side, frame = material; mount with item.z (in). */
export function art(k: Kit) {
  const { W, item: it } = k;
  const H = num(it.h, 30) * IN;
  const n = Math.max(1, Math.round(num(it.count, 1)));
  const frame = str(it.frame, 'furn:black');
  const gap = 0.07, fw = (W - gap * (n - 1)) / n;
  const s0 = Math.floor(k.rng() * 4);
  for (let i = 0; i < n; i++) frameAt(k, -W / 2 + fw / 2 + i * (fw + gap), fw, H, frame, (s0 + i) % 4);
}

/** Wall clock (diameter = W). Mount with item.z (in) = centre height. */
export function clock(k: Kit) {
  const r = k.W / 2, wallY = k.D / 2;
  const face = new THREE.CylinderGeometry(r, r, 0.02, 40); face.rotateX(HALF);
  k.place('furn:black', face, 0, wallY - 0.012, 0);
  const dial = new THREE.CylinderGeometry(r - 0.012, r - 0.012, 0.002, 40); dial.rotateX(HALF);
  k.place(str(k.item.color, 'furn:paper'), dial, 0, wallY - 0.0225, 0);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; k.box('furn:black', Math.sin(a) * (r - 0.03), wallY - 0.024, Math.cos(a) * (r - 0.03) - 0.008, i % 3 === 0 ? 0.007 : 0.004, 0.001, 0.016, { ry: a }); }
  const hand = (a: number, L: number, wd: number, y: number) => k.box('furn:black', Math.sin(a) * L * 0.4, y, Math.cos(a) * L * 0.4 - L / 2, wd, 0.001, L, { ry: a });
  hand(-1.0, r * 0.5, 0.008, wallY - 0.026);
  hand(1.05, r * 0.78, 0.005, wallY - 0.027);
  k.sphere('furn:brass', 0, wallY - 0.027, 0, 0.008, [1, 0.5, 1], 8);
}

/** Ceiling fan (static). h = ceiling height (in); light (bool) adds an opal light kit under the motor. */
export function fan(k: Kit) {
  const it = k.item;
  const ceil = num(it.h, 115) * IN, rodL = num(it.drop, 10) * IN, R = Math.min(k.W, 1.32) / 2 || 0.6;
  const body = str(it.color, 'furn:lacquerWhite'), blade = str(it.color2, body);
  const hub = ceil - rodL;
  k.lathe(body, 0, 0, ceil - 0.06, [[0.012, 0], [0.05, 0.005], [0.065, 0.06], [0.001, 0.06]], 18);
  k.cyl(body, 0, 0, hub, 0.012, rodL - 0.04, 8);
  k.lathe(body, 0, 0, hub - 0.085, [[0.001, 0], [0.05, 0.002], [0.1, 0.025], [0.108, 0.055], [0.085, 0.08], [0.03, 0.09], [0.012, 0.11]], 24);
  if (it.light) { // light kit: opal bowl under the motor
    k.cyl(body, 0, 0, hub - 0.1, 0.07, 0.018, 20);
    k.lathe('furn:lightOpal', 0, 0, hub - 0.165, [[0.001, 0], [0.05, 0.008], [0.085, 0.03], [0.098, 0.065]], 22);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 6.283 + 0.4;
    const c = Math.cos(a), s = Math.sin(a);
    k.rbox(body, c * 0.14, s * 0.14, hub - 0.048, 0.12, 0.045, 0.006, 0.002, 1, { rz: a, rx: 0.12 });
    const bl = R - 0.17;
    k.rbox(blade, c * (0.17 + bl / 2), s * (0.17 + bl / 2), hub - 0.05, bl, 0.125, 0.007, 0.003, 1, { rz: a, rx: 0.16 });
  }
}

/** Recessed down-lights spread on a grid over the footprint. h = ceiling height (in), grid = [nx, ny]. */
export function downlights(k: Kit) {
  const { W, D, item: it } = k;
  const ceil = num(it.h, 115) * IN;
  const [nx, ny] = (it.grid as [number, number] | undefined) ?? [2, 2];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = nx === 1 ? 0 : -W / 2 + (W * i) / (nx - 1), y = ny === 1 ? 0 : -D / 2 + (D * j) / (ny - 1);
    k.cyl('furn:lacquerWhite', x, y, ceil - 0.006, 0.052, 0.006, 20);
    k.cyl('furn:lightWarm', x, y, ceil - 0.0075, 0.04, 0.002, 18);
  }
}

/** Pendant lights. h = ceiling height (in), drop (in), count along x, variant 'dome' | 'globe' | 'linear' | 'cone'. */
export function pendant(k: Kit) {
  const { W, item: it } = k;
  const ceil = num(it.h, 115) * IN, drop = num(it.drop, 30) * IN;
  const variant = str(it.variant, 'dome');
  const n = variant === 'linear' ? 1 : Math.max(1, Math.round(num(it.count, 1)));
  const shade = str(it.color, 'furn:black');
  if (variant === 'linear') {
    const L = W;
    k.rbox(shade, 0, 0, ceil - 0.02, Math.min(0.5, L * 0.4), 0.06, 0.02, 0.006, 1);
    for (const s of [-1, 1]) k.rod(shade, [s * L * 0.38, 0, ceil - 0.01], [s * L * 0.38, 0, ceil - drop + 0.04], 0.0025, 4);
    k.rbox(shade, 0, 0, ceil - drop, L, 0.05, 0.045, 0.01, 1);
    k.box('furn:lightWarm', 0, 0, ceil - drop - 0.002, L - 0.03, 0.035, 0.003);
    return;
  }
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : -W / 2 + (W * (i + 0.5)) / n, d = drop + (n > 1 ? (i % 2) * 0.1 : 0), z = ceil - d;
    k.cyl(shade, x, 0, ceil - 0.025, 0.05, 0.025, 14);
    k.rod(shade, [x, 0, ceil - 0.02], [x, 0, z + 0.02], 0.0025, 4);
    if (variant === 'globe') {
      k.cyl('furn:brass', x, 0, z + 0.115, 0.03, 0.04, 12);
      k.sphere('furn:lightOpal', x, 0, z, 0.125, [1, 1, 1], 20);
    } else if (variant === 'cone') {
      const g = new THREE.CylinderGeometry(0.03, 0.17, 0.2, 26, 1, true);
      k.place('furn:lampShade', g, x, 0, z - 0.08);
      k.sphere('furn:lightOpal', x, 0, z - 0.1, 0.04, [1, 1, 1], 10);
    } else {
      const g = new THREE.LatheGeometry([[0.175, -0.19], [0.17, -0.15], [0.13, -0.07], [0.05, -0.01], [0.02, 0.0]].map(([r, h]) => new THREE.Vector2(r, h)), 26);
      k.place(shade, g, x, 0, z);
      k.place('furn:brass', (() => { const gi = new THREE.LatheGeometry([[0.018, -0.004], [0.048, -0.014], [0.127, -0.073], [0.166, -0.152], [0.171, -0.189]].map(([r, h]) => new THREE.Vector2(r, h)), 26); return gi; })(), x, 0, z);
      k.sphere('furn:lightOpal', x, 0, z - 0.12, 0.045, [1, 1, 1], 10);
    }
  }
}

/** Flush ceiling light (opal drum). h = ceiling height (in). */
export function flushLight(k: Kit) {
  const ceil = num(k.item.h, 115) * IN, r = Math.min(k.W, 0.5) / 2;
  k.cyl('furn:lacquerWhite', 0, 0, ceil - 0.02, r + 0.008, 0.02, 30);
  k.lathe('furn:lightOpal', 0, 0, ceil - 0.075, [[0.001, 0], [r * 0.9, 0.004], [r, 0.02], [r, 0.056]], 30);
}

/** Floor lamp: weighted base, slim stem, drum shade. */
export function floorLamp(k: Kit) {
  const H = num(k.item.h, 62) * IN;
  k.cyl('furn:black', 0, 0, 0, 0.14, 0.018, 24);
  k.cyl('furn:brass', 0, 0, 0.018, 0.011, H - 0.36, 10);
  const g = new THREE.CylinderGeometry(0.17, 0.2, 0.3, 28, 1, true);
  k.place('furn:lampShade', g, 0, 0, H - 0.17);
  k.cyl('furn:brass', 0, 0, H - 0.34, 0.03, 0.02, 10);
  k.solid(0, 0, 0, 0.24, 0.24, H);
}

/** Wall light (up / down cylinder). Mount with item.z (in). */
export function wallLight(k: Kit) {
  const wallY = k.D / 2;
  k.rbox('furn:black', 0, wallY - 0.012, -0.04, 0.07, 0.024, 0.08, 0.006, 1);
  k.cyl('furn:black', 0, wallY - 0.06, -0.1, 0.035, 0.2, 16);
  k.cyl('furn:lightWarm', 0, wallY - 0.06, 0.1, 0.028, 0.002, 12);
  k.cyl('furn:lightWarm', 0, wallY - 0.06, -0.102, 0.028, 0.002, 12);
}

/** Split AC indoor unit. Mount with item.z (in) = underside. */
export function ac(k: Kit) {
  const W = Math.min(Math.max(k.W, 0.75), 1.05), wallY = k.D / 2, d = 0.21, h = 0.29;
  k.rbox('furn:plasticWhite', 0, wallY - d / 2, 0, W, d, h, 0.045, 3);
  k.box('furn:plasticGrey', 0, wallY - d + 0.03, 0.012, W - 0.1, 0.07, 0.004, { rx: 0.5 });
  k.box('furn:shadow', 0, wallY - d - 0.0005, 0.2, W - 0.06, 0.001, 0.003);
  k.sphere('furn:fruitGreen', W / 2 - 0.09, wallY - d - 0.001, 0.09, 0.004, [1, 0.3, 1], 6);
}

/** Pooja mandir: timber shrine with marble plinth, pillars, stepped pediment, brass lamps, bells and framed deities (plain gilt frames).
 *  W = width along the wall, h = overall height (in). Back at +y. */
export function pooja(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'teak');
  const H = num(it.h, 84) * IN, bh = 0.72, wallY = D / 2;
  // base cabinet with drawers + doors
  k.box('furn:shadow', 0, 0.02, 0, W - 0.02, D - 0.05, 0.07);
  k.box(k.woodV(w), 0, 0.012, 0.07, W, D - 0.024, bh - 0.07 - 0.04);
  k.box('furn:shadow', 0, -D / 2 + 0.026, 0.07, W - 0.004, 0.004, bh - 0.11);
  const n = Math.max(2, Math.round(W / 0.45)), dw = W / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + dw * (i + 0.5);
    k.rbox(k.woodH(w), x, -D / 2 + 0.012, bh - 0.04 - 0.15, dw - 0.004, 0.02, 0.146, 0.003, 1);
    k.sphere('furn:brass', x, -D / 2 - 0.008, bh - 0.115, 0.012, [1, 1, 1], 8);
    k.rbox(k.woodV(w), x, -D / 2 + 0.012, 0.074, dw - 0.004, 0.02, bh - 0.04 - 0.15 - 0.078, 0.003, 1);
    k.rbox(k.woodV(w), x, -D / 2 + 0.0, 0.11, dw - 0.09, 0.012, bh - 0.04 - 0.15 - 0.15, 0.003, 1); // raised panel
    k.sphere('furn:brass', x + (i % 2 === 0 ? 1 : -1) * (dw / 2 - 0.035), -D / 2 - 0.008, bh * 0.5, 0.011, [1, 1, 1], 8);
  }
  k.rbox('furn:marble', 0, -0.01, bh - 0.04, W + 0.03, D + 0.03, 0.04, 0.006, 1);
  // back panel + jaali lattice
  const z1 = H - 0.26;
  k.box(k.woodV(w), 0, wallY - 0.012, bh, W, 0.024, z1 - bh);
  const iw = W - 0.24, lz0 = bh + 0.5, lz1 = z1 - 0.06;
  k.box('furn:lightWarmDim', 0, wallY - 0.026, lz0, iw, 0.004, lz1 - lz0);
  const cols = Math.round(iw / 0.07), rows = Math.round((lz1 - lz0) / 0.07);
  for (let i = 0; i <= cols; i++) k.box(k.woodV(w), -iw / 2 + (iw * i) / cols, wallY - 0.034, lz0, 0.014, 0.012, lz1 - lz0);
  for (let j = 0; j <= rows; j++) k.box(k.woodH(w), 0, wallY - 0.036, lz0 + ((lz1 - lz0) * j) / rows - 0.007, iw, 0.012, 0.014);
  // turned pillars
  for (const s of [-1, 1]) {
    const px = s * (W / 2 - 0.06), py = -D / 2 + 0.08;
    k.rbox(k.woodV(w), px, py, bh, 0.1, 0.1, 0.06, 0.006, 1);
    k.lathe(k.woodV(w), px, py, bh + 0.06, [[0.04, 0], [0.045, 0.03], [0.03, 0.07], [0.036, 0.2], [0.03, (z1 - bh) * 0.5], [0.034, z1 - bh - 0.2], [0.028, z1 - bh - 0.12], [0.045, z1 - bh - 0.09], [0.04, z1 - bh - 0.06]], 14);
    k.rbox(k.woodV(w), px, py, z1 - 0.06, 0.1, 0.1, 0.06, 0.006, 1);
    k.box(k.woodV(w), px, (py + wallY) / 2, bh, 0.03, wallY - py, 0.02);
  }
  // canopy: stepped cornice + small dome finial
  k.rbox(k.woodH(w), 0, 0, z1, W + 0.04, D + 0.02, 0.05, 0.006, 1);
  k.rbox(k.woodH(w), 0, 0.01, z1 + 0.05, W - 0.06, D - 0.04, 0.045, 0.006, 1);
  k.rbox(k.woodH(w), 0, 0.02, z1 + 0.095, W - 0.2, D - 0.1, 0.04, 0.006, 1);
  k.lathe(k.woodV(w), 0, 0.02, z1 + 0.135, [[0.1, 0], [0.11, 0.02], [0.085, 0.055], [0.05, 0.085], [0.025, 0.1], [0.001, 0.105]], 18);
  k.lathe('furn:brass', 0, 0.02, z1 + 0.235, [[0.02, 0], [0.026, 0.012], [0.012, 0.03], [0.006, 0.05], [0.001, 0.06]], 10);
  // arch valance under the cornice
  const av = new THREE.Shape();
  const aw = W / 2 - 0.11;
  av.moveTo(-aw, 0); av.lineTo(aw, 0); av.lineTo(aw, -0.16); av.quadraticCurveTo(aw * 0.55, -0.15, aw * 0.35, -0.07); av.quadraticCurveTo(0, 0.02, -aw * 0.35, -0.07); av.quadraticCurveTo(-aw * 0.55, -0.15, -aw, -0.16); av.lineTo(-aw, 0);
  const ag = new THREE.ExtrudeGeometry(av, { depth: 0.02, bevelEnabled: false, curveSegments: 6 });
  k.place(k.woodH(w), ag, 0, -D / 2 + 0.09, z1);
  // marble step for the deities + gilt frames (kept plain)
  k.rbox('furn:marble', 0, wallY - 0.11, bh, W - 0.3, 0.16, 0.07, 0.005, 1);
  const nf = W > 1.0 ? 3 : 1;
  for (let i = 0; i < nf; i++) {
    const x = nf === 1 ? 0 : (i - 1) * 0.27, fh = i === 1 || nf === 1 ? 0.34 : 0.27, fw = fh * 0.74;
    k.rbox('furn:brass', x, wallY - 0.065, bh + 0.07, fw, 0.022, fh, 0.006, 1, { rx: 0.1 });
    k.box('furn:artGold', x, wallY - 0.0765, bh + 0.07 + 0.026, fw - 0.05, 0.001, fh - 0.05, { rx: 0.1 });
  }
  // brass: diyas, kalash, bell, incense, flower plate
  const top = bh;
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.2), y = -D / 2 + 0.14;
    k.lathe('furn:brass', x, y, top, [[0.001, 0], [0.035, 0], [0.012, 0.012], [0.009, 0.05], [0.03, 0.065], [0.042, 0.085], [0.036, 0.085], [0.001, 0.072]], 14);
    k.sphere('furn:flame', x, y, top + 0.1, 0.009, [1, 1, 2.1], 8);
  }
  k.lathe('furn:brass', -0.02, -0.03, top, [[0.001, 0], [0.04, 0], [0.065, 0.04], [0.06, 0.085], [0.035, 0.105], [0.045, 0.12], [0.001, 0.12]], 16); // kalash
  k.sphere('furn:coconut', -0.02, -0.03, top + 0.15, 0.042, [1, 1, 1.15], 10);
  k.lathe('furn:steel', 0.2, -0.06, top, [[0.001, 0], [0.085, 0], [0.095, 0.012], [0.09, 0.012], [0.001, 0.004]], 18); // thali
  for (let i = 0; i < 7; i++) k.sphere(i % 2 ? 'furn:flowerMarigold' : 'furn:flowerRed', 0.2 + Math.cos(i) * 0.045, -0.06 + Math.sin(i) * 0.045, top + 0.018, 0.016, [1, 1, 0.7], 6);
  // hanging bells
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.2);
    k.rod('furn:brass', [x, -D / 2 + 0.14, z1], [x, -D / 2 + 0.14, z1 - 0.28], 0.0025, 4);
    k.lathe('furn:brass', x, -D / 2 + 0.14, z1 - 0.35, [[0.036, 0], [0.032, 0.012], [0.026, 0.045], [0.012, 0.062], [0.004, 0.07]], 14);
    k.sphere('furn:brass', x, -D / 2 + 0.14, z1 - 0.352, 0.008, [1, 1, 1], 6);
  }
  // marigold garland swag across the front
  const gp: [number, number, number][] = [];
  for (let i = 0; i <= 18; i++) { const u = i / 18, x = (u - 0.5) * (W - 0.24); gp.push([x, -D / 2 + 0.07, z1 - 0.03 - 0.15 * Math.sin(u * Math.PI)]); }
  gp.forEach((p, i) => k.sphere(i % 3 === 1 ? 'furn:flowerRed' : 'furn:flowerMarigold', p[0], p[1], p[2], 0.02, [1, 1, 1], 6));
  k.solid(0, 0, 0, W - 0.02, D - 0.02, bh);
  k.solid(0, wallY - 0.04, bh, W - 0.02, 0.08, H - bh);
}

/** Tall brass floor lamp for the pooja (samai). */
export function samai(k: Kit) {
  const H = num(k.item.h, 34) * IN;
  k.lathe('furn:brass', 0, 0, 0, [[0.001, 0], [0.1, 0], [0.105, 0.012], [0.05, 0.035], [0.02, 0.07], [0.03, 0.1], [0.016, 0.14], [0.02, H * 0.5], [0.032, H * 0.53], [0.016, H * 0.58], [0.018, H - 0.1], [0.05, H - 0.07], [0.085, H - 0.04], [0.09, H - 0.028], [0.02, H - 0.03], [0.012, H - 0.01], [0.001, H]], 18);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; k.sphere('furn:flame', Math.cos(a) * 0.082, Math.sin(a) * 0.082, H - 0.012, 0.007, [1, 1, 2.2], 6); }
  k.solid(0, 0, 0, 0.14, 0.14, H);
}

export const decorBuilders = {
  rug, curtain, blind, art, clock, fan, downlights, pendant, flush_light: flushLight, floor_lamp: floorLamp, wall_light: wallLight, ac, pooja, samai,
};
