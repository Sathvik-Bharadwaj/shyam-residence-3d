// Bedroom: beds with dressed bedding, bedside tables, wardrobes (hinged / sliding, with loft), dressers.
import * as THREE from 'three';
import { Kit, cushionGeo, fab, flag, num, str, wood, type Wood } from './kit';
import { bookStack, photoFrame, tableLamp, tray, vase } from './props';

const HALF = Math.PI / 2;

/** Bed: W = overall width, D = overall length, headboard at +y. opts: color (upholstery), bedding, throw, h (headboard height in). */
export function bed(k: Kit) {
  const { W, D, item: it } = k;
  const upholstery = fab(it.color, 'furn:linenGrey');
  const bedding = fab(it.bedding, 'furn:linenWhite');
  const duvet = fab(it.duvet, 'furn:linenBeige');
  const accent = fab(it.throw, 'furn:fabricSage');
  const hbH = num(it.h, 46) * 0.0254;
  const hbT = 0.09, legH = 0.1, baseH = 0.22, matT = 0.24;
  const baseTop = legH + baseH, top = baseTop + matT - 0.02;
  const bodyD = D - hbT; // length in front of the headboard
  const yc = -hbT / 2; // centre of the body
  // legs
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.cyl('furn:black', sx * (W / 2 - 0.08), yc + sy * (bodyD / 2 - 0.08), 0, 0.018, legH + 0.01, 8, 0.026);
  // upholstered base
  k.rbox(upholstery, 0, yc, legH, W, bodyD, baseH, 0.035, 2);
  // headboard: board + vertical channels
  k.rbox(upholstery, 0, D / 2 - hbT / 2 + 0.01, 0.04, W + 0.04, hbT - 0.02, hbH - 0.04, 0.03, 2);
  const nch = Math.max(3, Math.round(W / 0.22));
  for (let i = 0; i < nch; i++) {
    const x = -W / 2 + (W * (i + 0.5)) / nch;
    k.place(upholstery, cushionGeo(W / nch - 0.004, hbH - baseTop - 0.06, 0.07, { re: 0.03, rc: 0.03, crown: 0.012, k: 2, m: 2 }), x, D / 2 - hbT + 0.012, (baseTop + hbH) / 2 + 0.01, { rx: -HALF });
  }
  // mattress
  const mW = W - 0.07, mD = bodyD - 0.06, my = yc - 0.01;
  k.rbox('furn:mattress', 0, my, baseTop - 0.02, mW, mD, matT, 0.055, 3);
  // pillows (two rows: sleeping pillows flat, shams leaning on the headboard)
  const np = W > 1.25 ? 2 : 1;
  const pw = np === 2 ? Math.min(0.7, mW / 2 - 0.03) : Math.min(0.7, mW - 0.1);
  const headY = D / 2 - hbT;
  for (let i = 0; i < np; i++) {
    const x = np === 2 ? (i === 0 ? -1 : 1) * (pw / 2 + 0.015) : 0;
    k.place(bedding, cushionGeo(pw, 0.44, 0.13, { re: 0.06, rc: 0.07, crown: 0.045, crownB: 0.02 }), x + k.rand(-0.01, 0.01), headY - 0.47, top + 0.075, { rx: -0.12, rz: k.rand(-0.04, 0.04) });
    k.place(bedding, cushionGeo(pw, 0.46, 0.13, { re: 0.06, rc: 0.07, crown: 0.05, crownB: 0.03 }), x, headY - 0.14, top + 0.2, { rx: -(HALF - 0.42) });
  }
  if (it.cushions !== false) {
    const cols = (it.cushions as string[] | undefined) ?? [accent, 'furn:boucleIvory'];
    cols.forEach((c, i) => {
      const x = cols.length === 1 ? 0 : (i - (cols.length - 1) / 2) * 0.42;
      k.place(fab(c, accent), cushionGeo(0.4, 0.4, 0.1, { re: 0.045, rc: 0.05, crown: 0.035, crownB: 0.03 }), x, headY - 0.42, top + 0.21, { rx: -(HALF - 0.55), rz: k.rand(-0.12, 0.12) });
    });
  }
  // duvet with a turned-back fold, draped over the sides and the foot
  const dTop = headY - 0.74, dFoot = -D / 2 + 0.005;
  const dLen = dTop - dFoot, dyc = (dTop + dFoot) / 2;
  k.cushion(duvet, 0, dyc, top - 0.015, mW + 0.05, dLen, 0.075, { re: 0.035, rc: 0.06, crown: 0.014 });
  for (const s of [-1, 1]) k.rbox(duvet, s * (mW / 2 + 0.012), dyc, baseTop + 0.03, 0.035, dLen - 0.03, top - baseTop - 0.0, 0.017, 2);
  k.rbox(duvet, 0, dFoot + 0.012, baseTop + 0.03, mW + 0.03, 0.035, top - baseTop, 0.017, 2);
  k.cushion(bedding, 0, dTop - 0.1, top + 0.045, mW + 0.06, 0.34, 0.06, { re: 0.03, rc: 0.05, crown: 0.01 });
  // throw across the foot
  if (it.throw !== false) {
    const ty = dFoot + 0.42;
    k.cushion(accent, 0, ty, top + 0.052, mW + 0.075, 0.46, 0.03, { re: 0.014, rc: 0.03, crown: 0.006, k: 2, m: 2 });
    for (const s of [-1, 1]) k.rbox(accent, s * (mW / 2 + 0.036), ty, baseTop - 0.04, 0.016, 0.45, top - baseTop + 0.1, 0.007, 1);
  }
  k.solid(0, yc, 0, W - 0.08, bodyD - 0.08, top + 0.05);
  k.solid(0, D / 2 - hbT / 2, 0, W - 0.06, hbT, hbH);
}

/** Bedside table with two drawers; `on`: 'lamp' (default) | 'books' | 'none'. Back at +y. */
export function bedside(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'walnut');
  const h = num(it.h, 20) * 0.0254, leg = 0.13;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.rod(k.woodV(w), [sx * (W / 2 - 0.035), sy * (D / 2 - 0.035), 0], [sx * (W / 2 - 0.045), sy * (D / 2 - 0.045), leg + 0.01], 0.011, 8, 0.017);
  k.rbox(k.woodV(w), 0, 0, leg, W, D, h - leg, 0.008, 1);
  const dh = (h - leg - 0.02) / 2;
  for (let i = 0; i < 2; i++) {
    k.rbox(k.woodH(w), 0, -D / 2 - 0.004, leg + 0.01 + i * dh, W - 0.02, 0.014, dh - 0.006, 0.003, 1);
    k.sphere('furn:brass', 0, -D / 2 - 0.02, leg + 0.01 + i * dh + dh / 2, 0.011, [1, 1, 1], 8);
  }
  const on = str(it.on, 'lamp');
  if (on === 'lamp') { tableLamp(k, 0.02, D * 0.12, h, 0.44, str(it.lampBase, 'furn:ceramicMatte')); bookStack(k, -W * 0.18, -D * 0.2, h, 1, 0.3); }
  else if (on === 'books') { bookStack(k, 0, 0, h, 3, 0.2); photoFrame(k, W * 0.2, D * 0.2, h, -0.3); }
  k.solid(0, 0, 0, W - 0.04, D - 0.04, h);
}

const FINISH = (k: Kit, c: string, vertical = true): string => {
  if (c === 'white') return 'furn:lacquerWhite';
  if (c === 'greige') return 'furn:lacquerGreige';
  if (c === 'sage') return 'furn:lacquerSage';
  if (c === 'dark') return 'furn:lacquerDark';
  const w = wood(c, 'oak') as Wood;
  return vertical ? k.woodV(w) : k.woodH(w);
};

/** Wardrobe. h = main carcass height (in), loft = overall height incl. loft cabinets (in), variant 'hinged' | 'sliding',
 *  color 'oak' | 'teak' | 'walnut' | 'white' | 'greige' | 'sage', mirror = index of a mirrored shutter (sliding). Back at +y. */
export function wardrobe(k: Kit) {
  const { W, D, item: it } = k;
  const H = num(it.h, 84) * 0.0254;
  const loft = num(it.loft, 0) * 0.0254;
  const variant = str(it.variant, W > 2.0 ? 'sliding' : 'hinged');
  const finish = str(it.color, 'oak');
  const door = FINISH(k, finish), side = FINISH(k, str(it.color2, finish));
  const plinth = 0.08, front = -D / 2;
  k.box('furn:shadow', 0, 0.02, 0, W - 0.012, D - 0.04, plinth);
  const topH = loft > H + 0.2 ? loft : H;
  k.box(side, 0, 0.014, plinth, W, D - 0.028, topH - plinth);
  k.box('furn:shadow', 0, front + 0.027, plinth, W - 0.006, 0.004, topH - plinth); // dark reveal behind the shutter gaps
  const z0 = plinth + 0.004, dh = H - z0 - 0.003;
  if (variant === 'sliding') {
    const n = W > 2.3 ? 3 : 2;
    const pw = W / n + 0.02;
    const mi = num(it.mirror, -1);
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + (W * (i + 0.5)) / n;
      const y = front + (i % 2 === 0 ? 0.012 : 0.036);
      if (i === mi) {
        k.rbox('furn:black', x, y, z0, pw, 0.02, dh, 0.003, 1);
        k.box('furn:mirror', x, y - 0.013, z0 + 0.025, pw - 0.05, 0.006, dh - 0.05);
      } else k.rbox(door, x, y, z0, pw, 0.02, dh, 0.003, 1);
      // recessed flush pull
      const hx = x + (i < n / 2 ? 1 : -1) * (pw / 2 - 0.05);
      k.box('furn:black', hx, y - (i === mi ? 0.018 : 0.012), 0.95, 0.022, 0.004, 0.32);
    }
    k.box('furn:black', 0, front + 0.024, H - 0.004, W, 0.05, 0.012);
    k.box('furn:black', 0, front + 0.024, plinth - 0.006, W, 0.05, 0.01);
  } else {
    const n = Math.max(2, Math.round(W / 0.5));
    const pw = W / n;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + pw * (i + 0.5);
      k.rbox(door, x, front + 0.012, z0, pw - 0.004, 0.022, dh, 0.003, 1);
      const pairLeft = i % 2 === 0 && i < n - 1;
      const hx = x + (pairLeft ? 1 : i % 2 === 1 ? -1 : 1) * (pw / 2 - 0.035);
      k.rbox('furn:black', hx, front - 0.016, 0.95, 0.012, 0.012, 0.3, 0.004, 1);
      for (const hz of [0.97, 1.23]) k.box('furn:black', hx, front - 0.006, hz, 0.01, 0.014, 0.01);
    }
  }
  if (topH > H) {
    const n = Math.max(2, Math.round(W / (variant === 'sliding' ? 0.6 : 0.5)));
    const pw = W / n;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + pw * (i + 0.5);
      k.rbox(door, x, front + 0.012, H + 0.004, pw - 0.004, 0.022, topH - H - 0.008, 0.003, 1);
      k.rbox('furn:black', x + (i % 2 === 0 ? 1 : -1) * (pw / 2 - 0.035), front - 0.012, H + 0.03, 0.012, 0.012, 0.1, 0.004, 1);
    }
  }
  k.solid(0, 0, 0, W - 0.02, D - 0.02, Math.min(topH, 2.4));
}

function roundMirror(k: Kit, x: number, y: number, z: number, r: number, frame = 'furn:black') {
  const disc = new THREE.CylinderGeometry(r, r, 0.006, 40);
  disc.rotateX(HALF);
  k.place('furn:mirror', disc, x, y - 0.012, z);
  const back = new THREE.CylinderGeometry(r + 0.006, r + 0.006, 0.012, 40);
  back.rotateX(HALF);
  k.place(frame, back, x, y - 0.006, z);
  k.place(frame, new THREE.TorusGeometry(r + 0.004, 0.009, 8, 48), x, y - 0.014, z);
}

/** Chest of drawers with a round mirror on the wall above. opts: mirror (false to omit), h (in), wood. Back at +y. */
export function dresser(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'oak');
  const h = num(it.h, 33) * 0.0254, leg = 0.13;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.rod(k.woodV(w), [sx * (W / 2 - 0.04), sy * (D / 2 - 0.04), 0], [sx * (W / 2 - 0.05), sy * (D / 2 - 0.05), leg + 0.01], 0.012, 8, 0.018);
  k.rbox(k.woodV(w), 0, 0.004, leg, W, D - 0.008, h - leg - 0.02, 0.006, 1);
  k.rbox(k.woodTop(w), 0, 0, h - 0.022, W + 0.012, D + 0.012, 0.022, 0.005, 1);
  const cols = W > 0.95 ? 2 : 1, rows = 3;
  const dw = (W - 0.02) / cols, dh = (h - leg - 0.04) / rows;
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = -W / 2 + 0.01 + dw * (c + 0.5), z = leg + 0.01 + r * dh;
    k.rbox(k.woodH(w), x, -D / 2 - 0.002, z, dw - 0.006, 0.016, dh - 0.006, 0.003, 1);
    k.rbox('furn:brass', x, -D / 2 - 0.016, z + dh / 2 - 0.005, Math.min(0.12, dw * 0.3), 0.012, 0.01, 0.004, 1);
  }
  if (it.decor !== false) {
    vase(k, -W * 0.3, 0.03, h, 0.24, 'furn:ceramicMatte', 'dry', 0.055);
    tray(k, W * 0.22, -0.01, h, 0.1);
  }
  if (it.mirror !== false) roundMirror(k, 0, D / 2, h + 0.2 + Math.min(0.4, W * 0.42), Math.min(0.4, W * 0.42), str(it.frame, 'furn:brass'));
  k.solid(0, 0, 0, W - 0.03, D - 0.03, h);
}

/** Wall mirror. variant 'round' | 'rect' | 'full' (full-length). z (in) = bottom edge height; back at +y (the wall). */
export function mirror(k: Kit) {
  const { W, D, item: it } = k;
  const H = num(it.h, 30) * 0.0254;
  const variant = str(it.variant, 'rect');
  if (variant === 'round') return roundMirror(k, 0, D / 2, W / 2, W / 2, str(it.frame, 'furn:black'));
  const frame = str(it.frame, 'furn:black');
  k.rbox(frame, 0, D / 2 - 0.012, 0, W, 0.024, H, 0.006, 1);
  k.box('furn:mirror', 0, D / 2 - 0.027, 0.012, W - 0.024, 0.006, H - 0.024);
}

export const bedroomBuilders = { bed, bedside, wardrobe, dresser, mirror };
void flag;
