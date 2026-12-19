// Roof-top services (water tank, solar water heater, PV panels), shop fit-outs (counter, racks, cartons), storage shelving.
import * as THREE from 'three';
import { Kit, IN, num, str } from './kit';

/** Overhead water tank on a low masonry / steel stand. W = diameter. */
export function waterTank(k: Kit) {
  const r = Math.min(k.W, k.D) / 2, h = num(k.item.h, 52) * IN, st = 0.3;
  const m = str(k.item.color, 'furn:tankBlack');
  k.box('furn:concrete', 0, 0, 0, r * 1.7, r * 1.7, st);
  const prof: [number, number][] = [[0.001, 0], [r * 0.96, 0], [r, 0.03]];
  const ribs = 5;
  for (let i = 0; i < ribs; i++) { const z = 0.06 + ((h * 0.78 - 0.06) * i) / ribs, dz = (h * 0.78 - 0.06) / ribs; prof.push([r, z], [r - 0.012, z + dz * 0.25], [r - 0.012, z + dz * 0.75], [r, z + dz]); }
  prof.push([r * 0.97, h * 0.8], [r * 0.7, h * 0.93], [r * 0.3, h * 0.985], [r * 0.3, h], [0.001, h]);
  k.lathe(m, 0, 0, st, prof, 28);
  k.cyl(m, 0, 0, st + h, r * 0.33, 0.03, 18);
  k.tube('furn:pvc', [[r * 0.85, 0, st + 0.1], [r + 0.12, 0, st + 0.1], [r + 0.14, 0, 0.05]], 0.02, 6, 8);
  k.tube('furn:pvc', [[0, r * 0.6, st + h * 0.9], [0, r + 0.1, st + h * 0.95], [0, r + 0.14, 0.05]], 0.016, 6, 10);
  k.solid(0, 0, 0, r * 1.7, r * 1.7, st + h);
}

/** Solar water heater: inclined evacuated-tube collector + insulated tank on a frame. Low edge at −y (aim it south). */
export function solarHeater(k: Kit) {
  const { W, D } = k;
  const tilt = 0.5, len = D / Math.cos(tilt) - 0.1, topZ = 0.18 + Math.sin(tilt) * len;
  const n = Math.max(6, Math.round(W / 0.075));
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.05 + ((W - 0.1) * i) / (n - 1);
    k.rod('furn:solarTube', [x, -D / 2 + 0.05, 0.18], [x, D / 2 - 0.1, topZ], 0.024, 8);
  }
  k.box('furn:alu', 0, -D / 2 + 0.04, 0.13, W, 0.06, 0.05);
  const tank = new THREE.CapsuleGeometry(0.21, W - 0.3, 6, 18); tank.rotateZ(Math.PI / 2);
  k.place('furn:steel', tank, 0, D / 2 - 0.12, topZ + 0.14);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.08);
    k.rod('furn:alu', [x, -D / 2 + 0.05, 0], [x, -D / 2 + 0.05, 0.14], 0.014, 6);
    k.rod('furn:alu', [x, D / 2 - 0.12, 0], [x, D / 2 - 0.12, topZ], 0.014, 6);
    k.rod('furn:alu', [x, -D / 2 + 0.05, 0.12], [x, D / 2 - 0.1, topZ - 0.06], 0.012, 6);
    k.rod('furn:alu', [x, D / 2 - 0.12, 0.05], [x, 0, (topZ - 0.06) * 0.55], 0.01, 6);
  }
  k.tube('furn:pvc', [[W / 2 - 0.2, D / 2 - 0.12, topZ + 0.3], [W / 2 - 0.2, D / 2 + 0.02, topZ + 0.25], [W / 2 - 0.2, D / 2 + 0.03, 0.04]], 0.014, 6, 10);
  k.solid(0, 0, 0, W - 0.05, D - 0.05, topZ + 0.35);
}

/** Row of PV modules on a tilted rail frame. W = array width, D = plan depth. count = modules. Low edge at −y. */
export function solarPanels(k: Kit) {
  const { W, D, item: it } = k;
  const n = Math.max(1, Math.round(num(it.count, W / 1.05)));
  const tilt = 0.26, len = D / Math.cos(tilt), z0 = 0.22;
  const pw = W / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + pw * (i + 0.5);
    k.rbox('furn:alu', x, 0, z0 + (Math.sin(tilt) * len) / 2 - 0.02, pw - 0.02, len, 0.035, 0.004, 1, { rx: -tilt });
    k.box('furn:solarPanel', x, 0, z0 + (Math.sin(tilt) * len) / 2 + 0.0165 - 0.02, pw - 0.05, len - 0.03, 0.003, { rx: -tilt });
  }
  const topZ = z0 + Math.sin(tilt) * len;
  for (let i = 0; i <= n; i += Math.max(1, Math.floor(n / 2))) {
    const x = Math.min(W / 2 - 0.06, Math.max(-W / 2 + 0.06, -W / 2 + pw * i));
    k.rod('furn:alu', [x, -D / 2 + 0.08, 0], [x, -D / 2 + 0.08, z0 - 0.02], 0.014, 6);
    k.rod('furn:alu', [x, D / 2 - 0.08, 0], [x, D / 2 - 0.08, topZ - 0.06], 0.014, 6);
    k.rod('furn:alu', [x, -D / 2 + 0.08, z0 - 0.04], [x, D / 2 - 0.08, topZ - 0.08], 0.012, 6);
  }
  k.solid(0, 0, 0, W - 0.05, D - 0.05, topZ);
}

const STOCK = ['furn:book1', 'furn:book2', 'furn:book3', 'furn:book4', 'furn:book5', 'furn:book6', 'furn:carton', 'furn:paper'];

/** Shelving rack with generic boxed stock. W along the wall, h = height (in). variant 'steel' | 'wood'. Back at +y. */
export function rack(k: Kit) {
  const { W, D, item: it } = k;
  const H = num(it.h, 80) * IN;
  const steel = it.variant !== 'wood';
  const fm = steel ? 'furn:steelDark' : k.woodV('oak'), sm = steel ? 'furn:lacquerGreige' : k.woodTop('oak');
  const bays = Math.max(1, Math.round(W / 0.95));
  for (let b = 0; b <= bays; b++) for (const sy of [-1, 1]) k.box(fm, -W / 2 + 0.02 + ((W - 0.04) * b) / bays, sy * (D / 2 - 0.02), 0, 0.035, 0.035, H);
  const rows = Math.max(3, Math.round(H / 0.42));
  const fill = it.stock !== false;
  for (let r = 0; r < rows; r++) {
    const z = 0.12 + ((H - 0.2) * r) / (rows - 1 || 1) * (rows > 1 ? (rows - 1) / rows : 1);
    k.box(sm, 0, 0, z, W - 0.02, D - 0.02, 0.025);
    if (!fill) continue;
    const gapH = (H - 0.2) / rows - 0.06;
    let x = -W / 2 + 0.06;
    while (x < W / 2 - 0.12) {
      const bw = k.rand(0.1, 0.3), bh = Math.min(gapH, k.rand(0.12, 0.3)), bd = Math.min(D - 0.06, k.rand(0.16, 0.3));
      if (x + bw > W / 2 - 0.04) break;
      if (k.rng() < 0.85) {
        if (k.rng() < 0.3) { const rr = Math.min(bw, bd) / 2 * 0.8; k.cyl(k.pick(['furn:ceramicMatte', 'furn:glassAmber', 'furn:plasticWhite', 'furn:steel']), x + bw / 2, 0, z + 0.025, rr, bh, 12); }
        else k.box(k.pick(STOCK), x + bw / 2, -D / 2 + 0.03 + bd / 2, z + 0.025, bw - 0.008, bd, bh);
      }
      x += bw + k.rand(0, 0.03);
    }
  }
  k.solid(0, 0, 0, W - 0.02, D - 0.02, Math.min(H, 2.2));
}

/** Shop counter with a glass display front and cash desk section. Staff side = BACK (+y). */
export function shopCounter(k: Kit) {
  const { W, D } = k;
  const h = 0.95;
  k.box('furn:shadow', 0, 0, 0, W - 0.04, D - 0.06, 0.08);
  const solidW = W * 0.42, glassW = W - solidW;
  // cash section (laminate) on the right
  k.box(k.woodV('walnut'), W / 2 - solidW / 2, 0, 0.08, solidW, D, h - 0.11);
  k.rbox('furn:quartzWhite', W / 2 - solidW / 2, 0, h - 0.03, solidW + 0.02, D + 0.04, 0.03, 0.004, 1);
  // glass display section
  const gx = -W / 2 + glassW / 2;
  k.box(k.woodV('walnut'), gx, 0, 0.08, glassW, D, 0.32);
  k.box('furn:lacquerWhite', gx, 0, 0.4, glassW - 0.04, D - 0.04, 0.012);
  k.box('furn:glassShelf', gx, 0, 0.66, glassW - 0.04, D - 0.06, 0.008);
  k.box('furn:glass', gx, -D / 2 + 0.006, 0.4, glassW - 0.01, 0.008, h - 0.4);
  k.box('furn:glass', -W / 2 + 0.006, 0, 0.4, 0.008, D - 0.02, h - 0.4);
  k.box('furn:glass', gx, 0, h - 0.008, glassW, D, 0.008);
  for (const sx of [-W / 2 + 0.012, -W / 2 + glassW - 0.012]) for (const sy of [-1, 1]) k.box('furn:alu', sx, sy * (D / 2 - 0.012), 0.4, 0.022, 0.022, h - 0.4);
  for (let i = 0; i < 6; i++) { const x = -W / 2 + 0.12 + ((glassW - 0.24) * i) / 5; k.box(STOCK[i % 6], x, 0, 0.412 + (i % 2) * 0.256, 0.12, 0.16, 0.07 + (i % 3) * 0.02); }
  // till + card machine
  k.rbox('furn:plasticBlack', W / 2 - solidW / 2, 0.02, h, 0.3, 0.26, 0.05, 0.01, 1);
  k.rbox('furn:plasticBlack', W / 2 - solidW / 2, 0.1, h + 0.05, 0.26, 0.02, 0.2, 0.006, 1, { rx: 0.3 });
  k.solid(0, 0, 0, W - 0.02, D - 0.02, h);
}

/** Stack of cardboard cartons. */
export function cartons(k: Kit) {
  const { W, D } = k;
  const n = Math.max(1, Math.round(W / 0.5));
  let top = 0;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (W * (i + 0.5)) / n;
    let z = 0;
    const layers = 1 + Math.floor(k.rng() * 3);
    for (let j = 0; j < layers; j++) {
      const h = k.rand(0.25, 0.4), w = Math.min(W / n - 0.03, k.rand(0.38, 0.5)), d = Math.min(D - 0.02, k.rand(0.34, 0.46));
      k.box('furn:carton', x + k.rand(-0.02, 0.02), k.rand(-0.02, 0.02), z, w, d, h, { rz: k.rand(-0.08, 0.08) });
      k.box('furn:paper', x, 0, z + h, 0.05, d * 0.98, 0.001);
      z += h + 0.001;
    }
    top = Math.max(top, z);
  }
  k.solid(0, 0, 0, W - 0.04, D - 0.04, top);
}

export const outdoorBuilders = { water_tank: waterTank, solar_heater: solarHeater, solar_panels: solarPanels, rack, shop_counter: shopCounter, cartons };
