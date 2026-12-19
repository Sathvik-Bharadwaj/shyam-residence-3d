// Modular kitchen & utility: base / wall / tall cabinets, counter with sink + hob + chimney, fridge, crockery unit, washer.
import * as THREE from 'three';
import { Kit, IN, flag, num, str, wood, type Wood } from './kit';
import { bowl, crockery, foldedCloth } from './props';

const TOE = 0.1, CARC = 0.84, TOP = 0.88; // toe-kick, carcass top, finished counter height

function front(k: Kit, c: string, vertical = true): string {
  if (c === 'white') return 'furn:lacquerWhite';
  if (c === 'greige') return 'furn:lacquerGreige';
  if (c === 'sage') return 'furn:lacquerSage';
  if (c === 'dark') return 'furn:lacquerDark';
  const w = wood(c, 'oak') as Wood;
  return vertical ? k.woodV(w) : k.woodH(w);
}
const topMat = (v: unknown) => (v === 'granite' ? 'furn:granite' : v === 'marble' ? 'furn:marble' : v === 'wood' ? 'furn:teak' : 'furn:quartzWhite');

/** gooseneck mixer tap standing at (x, y, z), spout towards −y */
function tap(k: Kit, x: number, y: number, z: number, h = 0.3, reach = 0.17, mat = 'furn:chrome') {
  k.cyl(mat, x, y, z, 0.024, 0.035, 12, 0.02);
  k.tube(mat, [[x, y, z + 0.03], [x, y, z + h * 0.8], [x, y - reach * 0.3, z + h], [x, y - reach * 0.8, z + h * 0.93], [x, y - reach, z + h * 0.72]], 0.011, 8, 18);
  k.rod(mat, [x + 0.02, y, z + 0.04], [x + 0.075, y - 0.01, z + 0.075], 0.006, 6);
}

/** Base cabinets with counter. W along the wall, back (+y) to the wall. opts: sink / hob (inches from the centre along x), wall (bool),
 *  splash (in), top, color, color2 (wall units), ceil (in), props (bool), endL / endR (bool: finished end panel waterfall). */
export function kitchenCounter(k: Kit) {
  const { W, D, item: it } = k;
  const col = str(it.color, 'greige');
  const fr = front(k, col), frH = front(k, col, false);
  const tm = topMat(it.top);
  const hasSink = typeof it.sink === 'number', hasHob = typeof it.hob === 'number';
  const sx = hasSink ? (it.sink as number) * IN : 0, hx = hasHob ? (it.hob as number) * IN : 0;
  const doorY = -D / 2 + 0.03; // centre plane of the fronts (counter overhangs them by 2 cm)

  // toe-kick, carcass, dark reveal
  k.box('furn:shadow', 0, 0.035, 0, W - 0.004, D - 0.09, TOE);
  k.box(fr, 0, 0.03, TOE, W, D - 0.06 - 0.02, CARC - TOE);
  k.box('furn:shadow', 0, doorY + 0.012, TOE, W - 0.004, 0.004, CARC - TOE);
  // modules
  const n = Math.max(1, Math.round(W / 0.6));
  const mw = W / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + mw * (i + 0.5);
    const overSink = hasSink && Math.abs(x - sx) < mw * 0.6, overHob = hasHob && Math.abs(x - hx) < mw * 0.6;
    const drawers = overHob || (!overSink && i % 2 === 1);
    const z0 = TOE + 0.004, zh = CARC - z0 - 0.004;
    if (drawers) {
      const hs = [0.36, 0.36, 0.28]; let z = z0;
      for (const f of hs) {
        const h = zh * f;
        k.rbox(frH, x, doorY, z, mw - 0.004, 0.02, h - 0.004, 0.003, 1);
        k.rbox('furn:black', x, doorY - 0.018, z + h - 0.05, Math.min(0.2, mw * 0.4), 0.012, 0.012, 0.004, 1);
        z += h;
      }
    } else {
      const two = mw > 0.5;
      for (const s of two ? [-1, 1] : [0]) {
        const dw = two ? mw / 2 : mw;
        k.rbox(fr, x + (s * dw) / 2, doorY, z0, dw - 0.004, 0.02, zh, 0.003, 1);
        k.rbox('furn:black', x + (s * dw) / 2 - s * (dw / 2 - 0.035) + (s === 0 ? dw / 2 - 0.035 : 0), doorY - 0.018, CARC - 0.2, 0.012, 0.012, 0.14, 0.004, 1);
      }
    }
  }
  // counter top (cut out for the sink)
  const tt = TOP - CARC;
  const sw = 0.5, sd = Math.min(0.4, D - 0.2), sy = -0.02;
  if (hasSink) {
    const l = sx - sw / 2 - -W / 2, r = W / 2 - (sx + sw / 2);
    if (l > 0.01) k.rbox(tm, -W / 2 + l / 2, 0, CARC, l, D, tt, 0.004, 1);
    if (r > 0.01) k.rbox(tm, W / 2 - r / 2, 0, CARC, r, D, tt, 0.004, 1);
    const fd = sy - sd / 2 - -D / 2, bd = D / 2 - (sy + sd / 2);
    k.box(tm, sx, -D / 2 + fd / 2, CARC, sw, fd, tt); k.box(tm, sx, D / 2 - bd / 2, CARC, sw, bd, tt);
    // steel bowl
    const bz = TOP - 0.2;
    k.box('furn:steel', sx, sy, bz, sw, sd, 0.006);
    k.box('furn:steel', sx - sw / 2 + 0.003, sy, bz, 0.006, sd, 0.2 - 0.004); k.box('furn:steel', sx + sw / 2 - 0.003, sy, bz, 0.006, sd, 0.2 - 0.004);
    k.box('furn:steel', sx, sy - sd / 2 + 0.003, bz, sw, 0.006, 0.2 - 0.004); k.box('furn:steel', sx, sy + sd / 2 - 0.003, bz, sw, 0.006, 0.2 - 0.004);
    k.cyl('furn:chrome', sx, sy, bz + 0.006, 0.04, 0.004, 14);
    tap(k, sx, sy + sd / 2 + 0.06, TOP, 0.32, 0.2);
    k.cyl('furn:ceramicMatte', sx + sw / 2 + 0.07, D / 2 - 0.1, TOP, 0.028, 0.14, 10, 0.022); // soap dispenser
    k.rod('furn:chrome', [sx + sw / 2 + 0.07, D / 2 - 0.1, TOP + 0.14], [sx + sw / 2 + 0.07, D / 2 - 0.13, TOP + 0.175], 0.005, 6);
  } else k.rbox(tm, 0, 0, CARC, W, D, tt, 0.004, 1);
  // backsplash
  const splash = num(it.splash, 23) * IN;
  if (splash > 0.02) k.box(str(it.splashMat, 'furn:backsplash'), 0, D / 2 - 0.005, TOP, W, 0.01, splash);

  // hob + chimney
  const ceil = num(it.ceil, 115) * IN;
  if (hasHob) {
    k.rbox('furn:screen', hx, -0.02, TOP, 0.74, 0.5, 0.01, 0.004, 1);
    const burners: [number, number, number][] = [[-0.22, 0.09, 0.05], [0.22, 0.09, 0.045], [-0.22, -0.13, 0.04], [0.22, -0.13, 0.05]];
    for (const [bx, by, br] of burners) {
      k.cyl('furn:steel', hx + bx, -0.02 + by, TOP + 0.01, br + 0.02, 0.006, 16);
      k.cyl('furn:black', hx + bx, -0.02 + by, TOP + 0.016, br, 0.016, 14, br * 0.8);
      for (let j = 0; j < 4; j++) { const a = (j / 4) * 6.283 + 0.785; k.rod('furn:black', [hx + bx + Math.cos(a) * 0.03, -0.02 + by + Math.sin(a) * 0.03, TOP + 0.04], [hx + bx + Math.cos(a) * 0.105, -0.02 + by + Math.sin(a) * 0.105, TOP + 0.04], 0.005, 5); }
      k.place('furn:black', (() => { const g = new THREE.TorusGeometry(0.105, 0.005, 5, 20); g.rotateX(Math.PI / 2); return g; })(), hx + bx, -0.02 + by, TOP + 0.026);
    }
    for (let j = 0; j < 4; j++) k.cyl('furn:steel', hx - 0.12 + j * 0.08, -0.235, TOP + 0.01, 0.017, 0.022, 12);
    // chimney hood
    const cz = TOP + 0.7, cw = 0.76;
    k.rbox('furn:steel', hx, D / 2 - 0.25, cz, cw, 0.5, 0.06, 0.008, 1);
    k.box('furn:screen', hx, D / 2 - 0.25 - 0.251, cz + 0.008, cw - 0.02, 0.002, 0.044);
    k.box('furn:shadow', hx, D / 2 - 0.25, cz - 0.002, cw - 0.06, 0.44, 0.004);
    k.rbox('furn:steel', hx, D / 2 - 0.15, cz + 0.06, 0.3, 0.3, Math.max(0.1, ceil - cz - 0.06), 0.006, 1);
  }
  // wall cabinets
  if (flag(it.wall)) {
    const wz = 1.5, wh = Math.min(0.75, ceil - wz - 0.02), wd = 0.34;
    const fr2 = front(k, str(it.color2, col));
    const wy = D / 2 - wd / 2;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + mw * (i + 0.5);
      if (hasHob && Math.abs(x - hx) < mw / 2 + 0.38) continue;
      k.box(fr2, x, wy + 0.012, wz, mw, wd - 0.024, wh);
      k.box('furn:shadow', x, wy - wd / 2 + 0.026, wz, mw - 0.004, 0.004, wh);
      const two = mw > 0.5;
      for (const s of two ? [-1, 1] : [0]) {
        const dw = two ? mw / 2 : mw;
        k.rbox(fr2, x + (s * dw) / 2, wy - wd / 2 + 0.012, wz + 0.003, dw - 0.004, 0.02, wh - 0.006, 0.003, 1);
        k.rbox('furn:black', x + (s === 0 ? dw / 2 - 0.035 : s * 0.035), wy - wd / 2 - 0.006, wz + 0.03, 0.012, 0.012, 0.12, 0.004, 1);
      }
      k.box('furn:ledStrip', x, wy - 0.03, wz - 0.006, mw - 0.06, 0.02, 0.006);
    }
  }
  // counter-top props placed in the free stretches
  if (it.props !== false) {
    const busy: [number, number][] = [];
    if (hasSink) busy.push([sx - 0.42, sx + 0.42]);
    if (hasHob) busy.push([hx - 0.48, hx + 0.48]);
    const free = (x: number, half: number) => x - half > -W / 2 + 0.03 && x + half < W / 2 - 0.03 && busy.every(([a, b]) => x + half < a || x - half > b);
    const kinds = ['kettle', 'jars', 'board', 'bowl', 'mixer', 'bottles'];
    let x = -W / 2 + 0.2, ki = Math.floor(k.rng() * 6);
    while (x < W / 2 - 0.15) {
      if (free(x, 0.14)) {
        const kind = kinds[ki++ % kinds.length], y = D / 2 - 0.16;
        if (kind === 'kettle') {
          k.lathe('furn:steel', x, y, TOP, [[0.001, 0], [0.075, 0], [0.078, 0.02], [0.062, 0.17], [0.05, 0.19], [0.001, 0.2]], 16);
          k.tube('furn:plasticBlack', [[x + 0.06, y, TOP + 0.17], [x + 0.12, y, TOP + 0.16], [x + 0.12, y, TOP + 0.05], [x + 0.075, y, TOP + 0.03]], 0.009, 6, 10);
          k.cyl('furn:plasticBlack', x, y, TOP + 0.2, 0.012, 0.018, 8);
        } else if (kind === 'jars') {
          for (let j = 0; j < 3; j++) { const h = 0.16 - j * 0.03; k.cyl('furn:ceramicMatte', x - 0.1 + j * 0.1, y + 0.02, TOP, 0.042, h, 12); k.cyl(k.woodTop('teak'), x - 0.1 + j * 0.1, y + 0.02, TOP + h, 0.044, 0.018, 12); }
        } else if (kind === 'board') {
          k.rbox(k.woodV('teak'), x, D / 2 - 0.04, TOP + 0.01, 0.26, 0.018, 0.36, 0.006, 1, { rx: 0.12 });
          k.rbox(k.woodV('walnut'), x + 0.06, D / 2 - 0.065, TOP + 0.008, 0.2, 0.016, 0.28, 0.006, 1, { rx: 0.14 });
        } else if (kind === 'bowl') bowl(k, x, y - 0.06, TOP, 0.12, 'furn:ceramicMatte', true);
        else if (kind === 'mixer') {
          k.rbox('furn:plasticWhite', x, y, TOP, 0.17, 0.17, 0.12, 0.03, 2);
          k.cyl('furn:steel', x, y, TOP + 0.12, 0.055, 0.17, 12, 0.065);
          k.cyl('furn:plasticBlack', x, y, TOP + 0.29, 0.067, 0.02, 12);
        } else {
          for (let j = 0; j < 3; j++) { k.cyl(j === 1 ? 'furn:glassGreen' : 'furn:glassAmber', x - 0.07 + j * 0.07, y + 0.03, TOP, 0.027, 0.19, 10); k.cyl('furn:black', x - 0.07 + j * 0.07, y + 0.03, TOP + 0.19, 0.012, 0.05, 8); }
        }
        x += 0.55 + k.rand(0, 0.25);
      } else x += 0.12;
    }
  }
  k.solid(0, 0, 0, W - 0.02, D - 0.03, TOP);
}

function ovenFront(k: Kit, x: number, y: number, z: number, w: number, h: number, micro = false) {
  k.rbox('furn:screen', x, y, z, w, 0.02, h, 0.004, 1);
  k.box('furn:steel', x, y - 0.011, z + h - 0.075, w - 0.01, 0.002, 0.07);
  k.box('furn:screen', x, y - 0.0125, z + h - 0.06, w * 0.3, 0.001, 0.04);
  for (const s of [-1, 1]) k.cyl('furn:steel', x + s * w * 0.32, y - 0.012, z + h - 0.04, 0.014, 0.016, 12, undefined, { rx: Math.PI / 2 });
  if (!micro) k.rod('furn:steel', [x - w / 2 + 0.05, y - 0.04, z + h - 0.11], [x + w / 2 - 0.05, y - 0.04, z + h - 0.11], 0.008, 8);
  else k.rod('furn:steel', [x + w / 2 - 0.06, y - 0.035, z + 0.04], [x + w / 2 - 0.06, y - 0.035, z + h - 0.11], 0.007, 8);
  if (!micro) for (const s of [-1, 1]) k.rod('furn:steel', [x + s * (w / 2 - 0.05), y - 0.01, z + h - 0.11], [x + s * (w / 2 - 0.05), y - 0.04, z + h - 0.11], 0.006, 6);
}

/** Tall units (pantry + built-in oven / microwave tower). W along the wall, h = height (in). opts: color, oven (module index, −1 none). */
export function kitchenTall(k: Kit) {
  const { W, D, item: it } = k;
  const H = num(it.h, 86) * IN;
  const col = str(it.color, 'oak');
  const fr = front(k, col);
  const doorY = -D / 2 + 0.012;
  k.box('furn:shadow', 0, 0.035, 0, W - 0.004, D - 0.07, TOE);
  k.box(fr, 0, 0.014, TOE, W, D - 0.028, H - TOE);
  k.box('furn:shadow', 0, doorY + 0.014, TOE, W - 0.004, 0.004, H - TOE);
  const n = Math.max(1, Math.round(W / 0.6)), mw = W / n;
  const ovenAt = num(it.oven, n > 1 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + mw * (i + 0.5);
    if (i === ovenAt) {
      k.rbox(front(k, col, false), x, doorY, TOE + 0.004, mw - 0.004, 0.02, 0.62 - 0.008, 0.003, 1);
      k.rbox('furn:black', x, doorY - 0.018, TOE + 0.52, 0.2, 0.012, 0.012, 0.004, 1);
      ovenFront(k, x, doorY, TOE + 0.62, mw - 0.006, 0.59);
      ovenFront(k, x, doorY, TOE + 1.215, mw - 0.006, 0.38, true);
      const z = TOE + 1.6;
      k.rbox(fr, x, doorY, z, mw - 0.004, 0.02, H - z - 0.004, 0.003, 1);
    } else {
      const split = 1.42;
      k.rbox(fr, x, doorY, TOE + 0.004, mw - 0.004, 0.02, split - TOE - 0.008, 0.003, 1);
      k.rbox(fr, x, doorY, split, mw - 0.004, 0.02, H - split - 0.004, 0.003, 1);
      const hx = x + (i % 2 === 0 ? 1 : -1) * (mw / 2 - 0.04);
      k.rbox('furn:black', hx, doorY - 0.018, 0.95, 0.012, 0.012, 0.36, 0.004, 1);
      k.rbox('furn:black', hx, doorY - 0.018, split + 0.04, 0.012, 0.012, 0.2, 0.004, 1);
    }
  }
  k.solid(0, 0, 0, W - 0.02, D - 0.02, Math.min(H, 2.3));
}

/** Refrigerator, h = height (in). Side-by-side when ≥ 0.8 m wide, else bottom-freezer double door. Back at +y. */
export function fridge(k: Kit) {
  const { W, D, item: it } = k;
  const H = Math.max(num(it.h, 70) * IN, 1.0);
  const body = 'furn:steelDark', doorM = str(it.color, 'furn:steel');
  const dd = 0.075, by = dd / 2 + 0.01;
  k.box('furn:plasticBlack', 0, by, 0, W - 0.04, D - dd - 0.06, 0.03);
  k.rbox(body, 0, by, 0.025, W, D - dd - 0.01, H - 0.025, 0.008, 1);
  const dy = -D / 2 + dd / 2;
  if (W >= 0.8) {
    for (const s of [-1, 1]) {
      k.rbox(doorM, (s * W) / 4, dy, 0.045, W / 2 - 0.005, dd, H - 0.05, 0.014, 2);
      k.rbox('furn:steelDark', s * 0.035, dy - dd / 2 - 0.022, H * 0.32, 0.018, 0.02, H * 0.42, 0.006, 1);
      for (const hz of [H * 0.34, H * 0.72]) k.box('furn:steelDark', s * 0.035, dy - dd / 2 - 0.008, hz, 0.014, 0.02, 0.014);
    }
    k.rbox('furn:screen', -W / 4, dy - dd / 2 - 0.001, H * 0.55, W * 0.24, 0.003, 0.3, 0.001, 1); // dispenser panel
  } else {
    const fz = H * 0.36;
    k.rbox(doorM, 0, dy, 0.045, W - 0.005, dd, fz - 0.05, 0.014, 2);
    k.rbox(doorM, 0, dy, fz, W - 0.005, dd, H - fz - 0.005, 0.014, 2);
    k.rbox('furn:steelDark', W / 2 - 0.045, dy - dd / 2 - 0.022, fz + 0.06, 0.018, 0.02, H * 0.36, 0.006, 1);
    k.rbox('furn:steelDark', W / 2 - 0.045, dy - dd / 2 - 0.022, fz - 0.26, 0.018, 0.02, 0.2, 0.006, 1);
  }
  k.solid(0, 0, 0, W - 0.02, D - 0.02, H);
}

/** Crockery / display unit: closed base + glass-fronted upper with shelves. h = overall height (in). variant 'low' = sideboard only. */
export function crockeryUnit(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'walnut');
  const H = num(it.h, 84) * IN, bh = 0.86;
  const low = it.variant === 'low';
  k.box('furn:shadow', 0, 0.02, 0, W - 0.01, D - 0.05, 0.08);
  k.box(k.woodV(w), 0, 0.012, 0.08, W, D - 0.024, bh - 0.08 - 0.025);
  k.box('furn:shadow', 0, -D / 2 + 0.026, 0.08, W - 0.004, 0.004, bh - 0.105);
  k.rbox(str(it.top, 'furn:quartzWhite'), 0, 0, bh - 0.025, W + 0.01, D + 0.01, 0.025, 0.004, 1);
  const n = Math.max(2, Math.round(W / 0.48)), dw = W / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + dw * (i + 0.5);
    k.rbox(k.woodV(w), x, -D / 2 + 0.012, 0.084, dw - 0.004, 0.02, bh - 0.113, 0.003, 1);
    k.rbox('furn:brass', x + (i % 2 === 0 ? 1 : -1) * (dw / 2 - 0.035), -D / 2 - 0.006, bh - 0.3, 0.012, 0.012, 0.16, 0.004, 1);
  }
  if (low) {
    bowl(k, -W * 0.25, 0, bh, 0.13, 'furn:ceramicMatte', true);
    k.solid(0, 0, 0, W - 0.02, D - 0.02, bh);
    return;
  }
  // upper: frame, shelves, glass doors
  const ud = Math.min(D, 0.34), uy = D / 2 - ud / 2, z0 = bh + 0.32, t = 0.02;
  for (const s of [-1, 1]) k.box(k.woodV(w), s * (W / 2 - t / 2), uy, z0, t, ud, H - z0);
  k.box(k.woodV(w), 0, D / 2 - 0.006, z0, W - 2 * t, 0.012, H - z0);
  k.box(k.woodTop(w), 0, uy, H - t, W - 2 * t, ud, t); k.box(k.woodTop(w), 0, uy, z0, W - 2 * t, ud, t);
  const rows = Math.max(2, Math.round((H - z0) / 0.36)), rh = (H - z0 - t) / rows;
  for (let r = 0; r < rows; r++) {
    const z = z0 + t + r * rh;
    if (r > 0) k.box('furn:glassShelf', 0, uy + 0.01, z - 0.008, W - 2 * t, ud - 0.04, 0.008);
    crockery(k, -W / 2 + t + 0.02, W / 2 - t - 0.02, uy + 0.02, z, r % 2 === 1);
  }
  const gn = Math.max(2, Math.round(W / 0.5)), gw = (W - 2 * t) / gn;
  for (let i = 0; i < gn; i++) {
    const x = -W / 2 + t + gw * (i + 0.5), y = uy - ud / 2 + 0.01, hh = H - z0 - 0.006, fw = 0.035;
    k.box('furn:glass', x, y, z0 + 0.003 + fw, gw - 2 * fw, 0.005, hh - 2 * fw);
    k.box(k.woodV(w), x - gw / 2 + fw / 2 + 0.002, y, z0 + 0.003, fw, 0.02, hh); k.box(k.woodV(w), x + gw / 2 - fw / 2 - 0.002, y, z0 + 0.003, fw, 0.02, hh);
    k.box(k.woodH(w), x, y, z0 + 0.003, gw - 2 * fw, 0.02, fw); k.box(k.woodH(w), x, y, z0 + 0.003 + hh - fw, gw - 2 * fw, 0.02, fw);
    k.sphere('furn:brass', x + (i % 2 === 0 ? 1 : -1) * (gw / 2 - 0.02), y - 0.018, z0 + 0.25, 0.01, [1, 1, 1], 8);
  }
  // serving zone decor between base and upper
  bowl(k, -W * 0.28, -0.03, bh, 0.12, 'furn:ceramicMatte', true);
  k.cyl('furn:steel', W * 0.2, 0, bh, 0.06, 0.2, 14, 0.045);
  k.solid(0, 0, 0, W - 0.02, D - 0.02, bh);
  k.solid(0, uy, bh, W - 0.02, ud - 0.02, Math.min(H, 2.2) - bh);
}

/** Front-loading washing machine. Back at +y. */
export function washer(k: Kit) {
  const { W, D } = k;
  const H = 0.85;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.cyl('furn:plasticBlack', sx * (W / 2 - 0.06), sy * (D / 2 - 0.06), 0, 0.022, 0.02, 8);
  k.rbox('furn:plasticWhite', 0, 0, 0.015, W, D, H - 0.015, 0.018, 2);
  const fy = -D / 2;
  k.box('furn:plasticGrey', 0, fy - 0.001, H - 0.12, W - 0.03, 0.002, 0.09);
  k.box('furn:screen', W * 0.12, fy - 0.0025, H - 0.105, W * 0.28, 0.001, 0.05);
  k.cyl('furn:steel', W * 0.36, fy - 0.004, H - 0.075, 0.03, 0.02, 16, undefined, { rx: Math.PI / 2 });
  k.box('furn:plasticWhite', -W * 0.28, fy - 0.003, H - 0.105, W * 0.3, 0.004, 0.06);
  const dz = H * 0.47, r = Math.min(W * 0.33, 0.21);
  const ring = new THREE.TorusGeometry(r, 0.028, 10, 36);
  k.place('furn:steel', ring, 0, fy - 0.012, dz);
  k.sphere('furn:screen', 0, fy + 0.012, dz, r - 0.015, [1, 0.22, 1], 18);
  k.solid(0, 0, 0, W - 0.03, D - 0.03, H);
}

/** Folding clothes-drying stand with a couple of towels. W = length. */
export function dryingRack(k: Kit) {
  const { W, D } = k;
  const H = 0.95;
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.02);
    k.rod('furn:steel', [x, -D / 2, 0], [x, D / 2 - 0.05, H], 0.009, 6);
    k.rod('furn:steel', [x, D / 2, 0], [x, -D / 2 + 0.05, H], 0.009, 6);
  }
  const rails = 7;
  for (let i = 0; i < rails; i++) {
    const y = -D / 2 + 0.05 + ((D - 0.1) * i) / (rails - 1);
    k.rod('furn:steel', [-W / 2, y, H], [W / 2, y, H], 0.005, 5);
  }
  foldedCloth(k, 'furn:linenWhite', -W * 0.2, 0, H + 0.004, W * 0.42, D * 0.8, 1);
  k.rbox('furn:fabricSage', W * 0.22, -D / 2 + 0.06, H - 0.42, W * 0.36, 0.01, 0.43, 0.004, 1);
  k.rbox('furn:fabricSage', W * 0.22, -D / 2 + 0.105, H - 0.3, W * 0.36, 0.01, 0.31, 0.004, 1);
  k.box('furn:fabricSage', W * 0.22, -D / 2 + 0.083, H + 0.004, W * 0.36, 0.055, 0.006);
  k.solid(0, 0, 0, W - 0.04, D - 0.06, H);
}

export const kitchenBuilders = { kitchen_counter: kitchenCounter, utility_sink: kitchenCounter, kitchen_tall: kitchenTall, fridge, crockery: crockeryUnit, washer, drying_rack: dryingRack };
