// Bathroom fittings: WC (wall-hung / floor-mounted), vanity with counter-top basin + mixer + mirror, shower set, glass partition,
// towel rail, storage water heater. All items have their BACK (+y) on the wall they are fixed to.
import * as THREE from 'three';
import { Kit, IN, loftRings, num, str, wood, type V3 } from './kit';
import { foldedCloth } from './props';

/** egg-shaped outline (toilet bowl plan): half-width a, front length lf, back length lb; N points; y = height. z3 = +front. */
function egg(a: number, lf: number, lb: number, y: number, zc: number, N = 22): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    if (s >= 0) out.push([a * c, y, zc + lf * s]);
    else out.push([a * Math.sign(c) * Math.pow(Math.abs(c), 0.55), y, zc - lb * Math.pow(-s, 0.6)]);
  }
  return out;
}

/** WC. variant 'wall' (wall-hung, concealed cistern + flush plate) | 'floor' (one-piece with cistern). */
export function wc(k: Kit) {
  const { W, D, item: it } = k;
  const variant = str(it.variant, D > 0.62 ? 'floor' : 'wall');
  const m = 'furn:ceramic';
  const cist = variant === 'floor' ? 0.17 : 0;
  const proj = Math.min(Math.max(D - cist, 0.5), 0.6); // bowl projection from the wall / cistern
  const s = proj / 0.555, a = Math.min(Math.max(W / 2, 0.17), 0.2) / 0.185;
  const wallY = D / 2 - cist; // local y of the plane the bowl is fixed to
  const zc = -(wallY - 0.18 * s); // three-Z of the bowl centre line origin
  const R = (hw: number, lf: number, lb: number, z: number) => egg(hw * a, lf * s, lb * s, z, zc);
  const rings = variant === 'floor'
    ? [R(0.125, 0.2, 0.18, 0.0), R(0.12, 0.19, 0.18, 0.06), R(0.115, 0.2, 0.18, 0.14), R(0.15, 0.27, 0.18, 0.22), R(0.18, 0.345, 0.18, 0.32), R(0.186, 0.372, 0.18, 0.385), R(0.186, 0.375, 0.18, 0.405)]
    : [R(0.085, 0.12, 0.18, 0.115), R(0.13, 0.2, 0.18, 0.14), R(0.165, 0.3, 0.18, 0.22), R(0.183, 0.36, 0.18, 0.33), R(0.186, 0.372, 0.18, 0.385), R(0.186, 0.375, 0.18, 0.405)];
  const g = loftRings(rings, [0, rings[0][0][1], zc + 0.02], [0, 0.405, zc + 0.1]);
  k.add(m, g);
  // seat + lid (closed), slightly domed
  const L = (sc: number, z: number) => egg(0.186 * a * sc, 0.375 * s * sc, 0.105 * s * sc, z, zc + 0.0);
  k.add(m, loftRings([L(0.985, 0.404), L(1.005, 0.412), L(1.005, 0.424), L(0.99, 0.436), L(0.9, 0.444), L(0.6, 0.449)], [0, 0.404, zc + 0.1], [0, 0.45, zc + 0.1]));
  k.rbox(m, 0, wallY - 0.05, 0.36, 0.3 * a, 0.1, 0.06, 0.02, 2); // hinge block
  for (const sx of [-1, 1]) k.cyl('furn:chrome', sx * 0.075 * a, wallY - 0.085, 0.418, 0.012, 0.012, 10);
  if (variant === 'floor') {
    k.rbox(m, 0, D / 2 - cist / 2, 0.36, Math.min(W, 0.4), cist, 0.4, 0.03, 2);
    k.rbox(m, 0, D / 2 - cist / 2, 0.755, Math.min(W, 0.4) + 0.01, cist + 0.01, 0.03, 0.012, 2);
    k.cyl('furn:chrome', 0, D / 2 - cist / 2, 0.785, 0.022, 0.008, 14);
  } else {
    // flush plate on the wall
    k.rbox('furn:chromeSatin', 0, D / 2 - 0.006, 0.98, 0.24, 0.012, 0.16, 0.012, 2);
    for (const sx of [-1, 1]) k.cyl('furn:chrome', sx * 0.045 + (sx < 0 ? -0.012 : 0), D / 2 - 0.014, 1.06, sx < 0 ? 0.04 : 0.028, 0.008, 18, undefined, { rx: Math.PI / 2 });
  }
  // health faucet (hand spray) on the wall beside the pan
  const fx = Math.max(W / 2, 0.19) + 0.1;
  k.cyl('furn:chrome', fx, D / 2 - 0.02, 0.6, 0.02, 0.04, 10, undefined, { rx: Math.PI / 2 });
  k.rbox('furn:chrome', fx, D / 2 - 0.05, 0.68, 0.03, 0.03, 0.035, 0.008, 1);
  k.cyl('furn:chrome', fx, D / 2 - 0.055, 0.7, 0.011, 0.1, 8, 0.014, { rx: -0.35 });
  k.cyl('furn:plasticWhite', fx, D / 2 - 0.09, 0.8, 0.018, 0.022, 10, undefined, { rx: -1.2 });
  k.tube('furn:chrome', [[fx, D / 2 - 0.045, 0.6], [fx + 0.02, D / 2 - 0.08, 0.45], [fx + 0.05, D / 2 - 0.1, 0.36], [fx + 0.03, D / 2 - 0.085, 0.5], [fx, D / 2 - 0.055, 0.69]], 0.006, 6, 20);
  k.solid(0, 0, 0, Math.max(W, 0.36) - 0.06, D - 0.05, 0.45);
}

function mixer(k: Kit, x: number, y: number, z: number, h = 0.3, reach = 0.15) {
  k.cyl('furn:chrome', x, y, z, 0.026, 0.02, 14);
  k.cyl('furn:chrome', x, y, z + 0.02, 0.019, h - 0.04, 12);
  k.rod('furn:chrome', [x, y, z + h - 0.045], [x, y - reach, z + h - 0.075], 0.013, 10, 0.011);
  k.rod('furn:chrome', [x, y, z + h - 0.02], [x + 0.03, y + 0.005, z + h + 0.05], 0.007, 8);
}

/** Vanity: floating cabinet, counter, vessel basin, mixer, mirror (mirror:false to omit). Narrow (< 0.5 m) → wall-hung basin. */
export function basin(k: Kit) {
  const { W, D, item: it } = k;
  const wallY = D / 2;
  const mirrorOn = it.mirror !== false;
  if (W < 0.5) {
    // compact wall-hung basin with bottle trap
    const g = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    g.scale(W / 2, 0.15, Math.min(D, 0.42) / 2);
    k.place('furn:ceramic', g, 0, wallY - Math.min(D, 0.42) / 2, 0.84);
    k.rbox('furn:ceramic', 0, wallY - Math.min(D, 0.42) / 2, 0.83, W, Math.min(D, 0.42), 0.03, 0.014, 2);
    k.box('furn:shadow', 0, wallY - Math.min(D, 0.42) / 2 - 0.02, 0.8585, W * 0.62, Math.min(D, 0.42) * 0.5, 0.002);
    mixer(k, 0, wallY - 0.05, 0.86, 0.14, 0.11);
    k.tube('furn:chrome', [[0, wallY - 0.16, 0.7], [0, wallY - 0.16, 0.56], [0, wallY - 0.1, 0.52], [0, wallY - 0.01, 0.52]], 0.016, 8, 14);
    if (mirrorOn) { k.rbox('furn:black', 0, wallY - 0.01, 1.1, Math.max(W, 0.45), 0.02, 0.7, 0.006, 1); k.box('furn:mirror', 0, wallY - 0.0205, 1.11, Math.max(W, 0.45) - 0.02, 0.001, 0.68); }
    k.solid(0, wallY - Math.min(D, 0.42) / 2, 0, W - 0.04, Math.min(D, 0.42) - 0.04, 0.88);
    return;
  }
  const w = wood(it.wood, 'teak');
  const z0 = 0.46, ct = 0.78; // underside of the cabinet, counter height
  k.box(k.woodV(w), 0, 0.01, z0, W, D - 0.02, ct - z0 - 0.02);
  k.box('furn:shadow', 0, -D / 2 + 0.024, z0, W - 0.004, 0.004, ct - z0 - 0.02);
  const n = W > 0.95 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (W * (i + 0.5)) / n;
    k.rbox(k.woodH(w), x, -D / 2 + 0.012, z0 + 0.003, W / n - 0.004, 0.02, ct - z0 - 0.026, 0.003, 1);
    k.rbox('furn:black', x, -D / 2 - 0.006, ct - 0.085, Math.min(0.22, W / n * 0.4), 0.012, 0.012, 0.004, 1);
  }
  k.rbox(str(it.top, 'furn:quartzWhite'), 0, -0.005, ct - 0.02, W + 0.006, D + 0.01, 0.02, 0.004, 1);
  k.box(str(it.top, 'furn:quartzWhite'), 0, wallY - 0.006, ct, W + 0.006, 0.012, 0.08); // upstand
  // vessel basin
  const bx = n === 2 ? -W * 0.18 : 0, by = -0.01, br = Math.min(0.21, D * 0.42);
  const bowlG = new THREE.LatheGeometry([[0.001, 0.012], [br * 0.45, 0.0], [br * 0.9, 0.035], [br, 0.13], [br * 0.955, 0.13], [br * 0.86, 0.05], [br * 0.42, 0.022], [0.001, 0.026]].map(([r, h]) => new THREE.Vector2(r, h)), 26);
  bowlG.scale(1.12, 1, 0.82);
  k.place('furn:ceramic', bowlG, bx, by, ct);
  k.cyl('furn:chrome', bx, by, ct + 0.024, 0.02, 0.004, 12);
  mixer(k, bx, wallY - 0.07, ct, 0.3, 0.15);
  // accessories
  k.cyl('furn:ceramicMatte', bx + br + 0.12, wallY - 0.1, ct, 0.03, 0.13, 10, 0.026);
  k.rod('furn:chrome', [bx + br + 0.12, wallY - 0.1, ct + 0.13], [bx + br + 0.12, wallY - 0.135, ct + 0.165], 0.005, 6);
  k.cyl('furn:ceramicMatte', bx + br + 0.2, wallY - 0.09, ct, 0.032, 0.1, 10);
  if (n === 2) foldedCloth(k, 'furn:linenWhite', W * 0.3, -0.02, ct, 0.24, 0.3, 3);
  // open towel shelf under the cabinet
  k.rod('furn:black', [-W / 2 + 0.06, 0, z0 - 0.16], [W / 2 - 0.06, 0, z0 - 0.16], 0.008, 6);
  for (const sx of [-1, 1]) k.rod('furn:black', [sx * (W / 2 - 0.06), 0, z0 - 0.16], [sx * (W / 2 - 0.06), 0, z0], 0.008, 6);
  if (mirrorOn) {
    const mw = Math.min(W - 0.06, 0.9), mh = 0.8, mz = ct + 0.3;
    if (it.mirror === 'round') {
      const r = Math.min(mw, mh) / 2;
      const disc = new THREE.CylinderGeometry(r, r, 0.006, 40); disc.rotateX(Math.PI / 2);
      k.place('furn:mirror', disc, bx, wallY - 0.016, mz + r);
      const back = new THREE.CylinderGeometry(r + 0.008, r + 0.008, 0.014, 40); back.rotateX(Math.PI / 2);
      k.place('furn:black', back, bx, wallY - 0.007, mz + r);
    } else {
      k.rbox('furn:black', 0, wallY - 0.01, mz, mw, 0.02, mh, 0.012, 2);
      k.box('furn:mirror', 0, wallY - 0.0205, mz + 0.008, mw - 0.016, 0.001, mh - 0.016);
    }
    // wall light above the mirror
    k.rbox('furn:black', 0, wallY - 0.025, mz + mh + 0.08, 0.1, 0.05, 0.03, 0.008, 1);
    k.cyl('furn:lightWarm', 0, wallY - 0.06, mz + mh + 0.095, 0.018, Math.min(0.5, mw * 0.7), 10, undefined, { ry: Math.PI / 2 });
  }
  k.solid(0, 0, 0, W - 0.03, D - 0.03, ct + 0.12);
}

/** Shower set on the back wall: thermostatic mixer, riser, rain head, hand shower, floor drain. `drain: false` to omit. */
export function shower(k: Kit) {
  const { D, item: it } = k;
  const wallY = D / 2, c = 'furn:chrome';
  const top = num(it.h, 82) * IN;
  k.cyl(c, 0, wallY - 0.012, 1.0, 0.075, 0.012, 22, undefined, { rx: Math.PI / 2 });
  k.cyl(c, 0, wallY - 0.04, 1.0, 0.025, 0.05, 12, undefined, { rx: Math.PI / 2 });
  k.rod(c, [0, wallY - 0.06, 1.0], [0.06, wallY - 0.065, 1.03], 0.006, 6);
  k.tube(c, [[0, wallY - 0.03, 1.08], [0, wallY - 0.03, top - 0.06], [0, wallY - 0.08, top], [0, wallY - 0.36, top]], 0.011, 8, 22);
  k.cyl(c, 0, wallY - 0.36, top - 0.035, 0.012, 0.035, 8);
  k.cyl(c, 0, wallY - 0.36, top - 0.047, 0.115, 0.012, 26);
  k.cyl('furn:plasticGrey', 0, wallY - 0.36, top - 0.049, 0.1, 0.003, 22);
  // hand shower on a wall bracket + hose
  const hx = 0.2;
  k.cyl(c, hx, wallY - 0.02, 1.25, 0.018, 0.04, 10, undefined, { rx: Math.PI / 2 });
  k.cyl(c, hx, wallY - 0.055, 1.3, 0.011, 0.17, 8, 0.013, { rx: -0.35 });
  k.cyl(c, hx, wallY - 0.1, 1.4, 0.035, 0.014, 14, undefined, { rx: -1.25 });
  k.tube(c, [[0.03, wallY - 0.03, 0.96], [0.08, wallY - 0.05, 0.72], [0.17, wallY - 0.06, 0.66], [0.22, wallY - 0.05, 0.9], [hx, wallY - 0.045, 1.22]], 0.006, 6, 24);
  // corner shelf with bottles
  k.rbox('furn:glassShelf', -0.32, wallY - 0.07, 1.1, 0.26, 0.12, 0.008, 0.003, 1);
  k.cyl('furn:plasticWhite', -0.38, wallY - 0.07, 1.108, 0.03, 0.17, 10); k.cyl('furn:fabricSage', -0.31, wallY - 0.065, 1.108, 0.027, 0.14, 10); k.cyl('furn:fruitOrange', -0.25, wallY - 0.07, 1.108, 0.024, 0.11, 10);
  if (it.drain !== false) {
    k.box('furn:steel', 0, wallY - 0.42, 0, 0.13, 0.13, 0.004);
    for (let i = 0; i < 4; i++) k.box('furn:shadow', -0.04 + i * 0.027, wallY - 0.42, 0.004, 0.012, 0.1, 0.001);
  }
}

/** Frameless glass shower screen. W = length, h = height (in). `fix`: 'left' | 'right' = end fixed to a wall (gets the wall channel). */
export function glassPartition(k: Kit) {
  const { W, item: it } = k;
  const H = num(it.h, 80) * IN;
  k.box('furn:glass', 0, 0, 0.012, W - 0.006, 0.01, H - 0.012);
  k.box('furn:chrome', 0, 0, 0, W, 0.022, 0.014);
  const fix = str(it.fix, 'left');
  const fxs = fix === 'both' ? [-1, 1] : [fix === 'left' ? -1 : 1];
  for (const s of fxs) k.box('furn:chrome', s * (W / 2 - 0.004), 0, 0, 0.008, 0.022, H);
  if (fix !== 'both') {
    // stabiliser bar from the free top corner back to the wall the screen is fixed to
    const fx = fxs[0];
    k.rod('furn:chrome', [-fx * (W / 2 - 0.03), 0, H - 0.04], [fx * (W / 2), 0, H - 0.04], 0.008, 8);
    k.rbox('furn:chrome', -fx * (W / 2 - 0.03), 0, H - 0.065, 0.04, 0.03, 0.05, 0.006, 1);
  }
  k.solid(0, 0, 0, W, 0.06, H);
}

/** Towel rail on the wall with a hanging towel. W = bar length; mount with item.z (in). */
export function towelRail(k: Kit) {
  const { W, D, item: it } = k;
  const wallY = D / 2, y = wallY - 0.075;
  for (const s of [-1, 1]) { k.rod('furn:chrome', [s * (W / 2 - 0.02), wallY, 0], [s * (W / 2 - 0.02), y, 0], 0.008, 8); k.cyl('furn:chrome', s * (W / 2 - 0.02), wallY - 0.004, 0, 0.022, 0.008, 12, undefined, { rx: Math.PI / 2 }); }
  k.rod('furn:chrome', [-W / 2, y, 0], [W / 2, y, 0], 0.009, 10);
  const tm = str(it.color, 'furn:linenWhite'), tw = Math.min(W - 0.12, 0.5);
  k.rbox(tm, 0, y - 0.016, -0.5, tw, 0.014, 0.5, 0.006, 1);
  k.rbox(tm, 0, y + 0.016, -0.32, tw, 0.014, 0.32, 0.006, 1);
  k.cyl(tm, 0, y, -0.004, 0.022, tw, 8, undefined, { ry: Math.PI / 2 });
}

/** Storage water heater (vertical, wall-mounted). Mount with item.z (in). */
export function geyser(k: Kit) {
  const { W, D } = k;
  const r = Math.min(W, 0.4) / 2, h = 0.52, y = D / 2 - r - 0.01;
  k.lathe('furn:plasticWhite', 0, y, 0, [[0.001, 0], [r * 0.8, 0], [r, 0.05], [r, h - 0.05], [r * 0.8, h], [0.001, h]], 22);
  k.box('furn:plasticGrey', 0, y - r - 0.001, h * 0.28, 0.1, 0.004, 0.07);
  k.sphere('furn:fruitOrange', 0.025, y - r - 0.003, h * 0.28 + 0.045, 0.006, [1, 1, 1], 6);
  for (const s of [-1, 1]) k.tube('furn:steel', [[s * 0.06, y, 0], [s * 0.065, y + 0.02, -0.12], [s * 0.07, D / 2 - 0.02, -0.26], [s * 0.07, D / 2, -0.3]], 0.007, 6, 12);
}

export const bathBuilders = { wc, basin, shower, glass_partition: glassPartition, towel_rail: towelRail, geyser };
