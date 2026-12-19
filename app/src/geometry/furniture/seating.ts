// Seating: sofas, armchairs, poufs, dining / office / outdoor chairs, benches, window-seat cushions.
import * as THREE from 'three';
import { Kit, cushionGeo, fab, flag, num, wood } from './kit';

const HALF = Math.PI / 2;

/** Upholstered sofa / armchair. W = overall width, D = overall depth; opts: seats, color, pillows ([matKey…]), legs ('black'|'wood'). */
export function sofa(k: Kit) {
  const { W, D, item: it } = k;
  const fabric = fab(it.color, 'furn:boucleIvory');
  const legMat = it.legs === 'wood' ? k.woodV('walnut') : 'furn:black';
  const arm = W < 1.1 ? 0.11 : 0.15;
  const Wi = W - 2 * arm;
  const seats = Math.max(1, Math.round(num(it.seats, Wi / 0.64)));
  const legH = 0.12, baseH = 0.14, seatT = 0.19;
  const baseTop = legH + baseH, seatTop = baseTop + seatT - 0.01;
  const backT = 0.13;

  for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.cyl(legMat, sx * (W / 2 - 0.07), sy * (D / 2 - 0.07), 0, 0.014, legH + 0.01, 10, 0.022);
  if (W > 1.9) for (const sy of [-1, 1]) k.cyl(legMat, 0, sy * (D / 2 - 0.07), 0, 0.014, legH + 0.01, 10, 0.022);
  k.rbox(fabric, 0, 0, legH, W, D, baseH, 0.035, 2);
  k.rbox(fabric, 0, D / 2 - backT / 2, legH + 0.02, W - 0.01, backT, 0.60, 0.05, 2); // back frame → 0.74
  for (const s of [-1, 1]) k.rbox(fabric, s * (W / 2 - arm / 2), -0.005, legH + 0.02, arm, D - 0.01, 0.49, 0.055, 3); // arms → 0.63

  const sd = D - backT + 0.01; // seat cushion depth (slightly proud of the base at the front)
  const cw = Wi / seats;
  for (let i = 0; i < seats; i++) {
    const x = -Wi / 2 + cw * (i + 0.5);
    k.cushion(fabric, x + k.rand(-0.003, 0.003), -D / 2 + sd / 2 - 0.012, baseTop - 0.01, cw - 0.008, sd, seatT, { re: 0.065, rc: 0.06, crown: 0.022 + k.rand(0, 0.008), k: 3, m: 3 });
    // back cushion: stands on the seat, leaning against the back frame
    const lean = 0.2 + k.rand(-0.02, 0.02);
    k.place(fabric, cushionGeo(cw - 0.012, 0.43, 0.17, { re: 0.07, rc: 0.07, crown: 0.03, k: 3, m: 3 }), x, D / 2 - backT - 0.105, seatTop + 0.2, { rx: -(HALF - lean) });
  }
  // throw pillows
  const pillows = (it.pillows as string[] | undefined) ?? (seats >= 2 ? ['furn:fabricSage', 'furn:fabricRust'] : []);
  pillows.forEach((pm, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const inset = 0.25 + Math.floor(i / 2) * 0.36;
    k.place(fab(pm, 'furn:fabricSage'), cushionGeo(0.44, 0.44, 0.11, { re: 0.05, rc: 0.05, crown: 0.035, crownB: 0.03 }),
      side * (Wi / 2 - inset), D / 2 - backT - 0.26, seatTop + 0.21, { rx: -(HALF - 0.42), rz: side * -0.22 + k.rand(-0.08, 0.08), ry: k.rand(-0.06, 0.06) });
  });
  k.solid(0, 0, 0, W - 0.1, D - 0.1, 0.72);
}

/** Round pouf / ottoman. */
export function pouf(k: Kit) {
  const r = Math.min(k.W, k.D) / 2, h = num(k.item.h, 16) * 0.0254;
  const m = fab(k.item.color, 'furn:fabricMustard');
  k.lathe(m, 0, 0, 0.015, [[0.001, 0], [r * 0.82, 0], [r * 0.96, 0.03], [r, 0.09], [r, h - 0.11], [r * 0.96, h - 0.045], [r * 0.8, h - 0.018], [0.001, h - 0.012]], 24);
  k.cyl('furn:black', 0, 0, 0, r * 0.8, 0.016, 20);
  k.solid(0, 0, 0, r * 1.5, r * 1.5, h);
}

/** One dining chair at local (x, y), facing `face` (radians, 0 = seat faces −y of the item). Used by the dining table and stand-alone. */
export function chairAt(k: Kit, x: number, y: number, face: number, frame: string, seatMat: string) {
  const c = Math.cos(face), s = Math.sin(face);
  const P = (lx: number, ly: number, z: number): [number, number, number] => [x + lx * c - ly * s, y + lx * s + ly * c, z];
  const o = { rz: face };
  const sw = 0.45, sdp = 0.43, sh = 0.455;
  // legs (slightly splayed, tapered), rear legs run up into the back posts
  for (const sx of [-1, 1]) {
    k.rod(frame, P(sx * 0.2, -0.19, 0), P(sx * 0.185, -0.17, sh - 0.05), 0.013, 8, 0.019);
    k.rod(frame, P(sx * 0.2, 0.2, 0), P(sx * 0.19, 0.17, sh - 0.05), 0.013, 8, 0.019);
    k.rod(frame, P(sx * 0.19, 0.17, sh - 0.05), P(sx * 0.185, 0.235, 0.86), 0.017, 8, 0.013);
  }
  k.place(frame, new THREE.BoxGeometry(sw - 0.05, 0.035, sdp - 0.05), ...P(0, 0, sh - 0.055), o); // seat frame
  k.place(seatMat, cushionGeo(sw, sdp, 0.06, { re: 0.028, rc: 0.05, crown: 0.012, k: 2, m: 2 }), ...P(0, -0.005, sh - 0.01), o);
  // upholstered back pad, raked 10°
  k.place(seatMat, cushionGeo(sw - 0.03, 0.34, 0.045, { re: 0.022, rc: 0.06, crown: 0.01, k: 2, m: 2 }), ...P(0, 0.205, 0.69), { rz: face, rx: -(HALF - 0.17) });
}

export function diningChair(k: Kit) {
  chairAt(k, 0, 0, 0, k.woodV(wood(k.item.wood, 'teak')), fab(k.item.color, 'furn:linenBeige'));
  k.solid(0, 0, 0, 0.4, 0.4, 0.85);
}

/** Ergonomic office chair (5-star base, gas lift, mesh back). Faces −y. */
export function officeChair(k: Kit) {
  const seatMat = fab(k.item.color, 'furn:fabricCharcoal');
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const ex = Math.cos(a) * 0.3, ey = Math.sin(a) * 0.3;
    k.rod('furn:black', [0, 0, 0.1], [ex, ey, 0.065], 0.02, 6, 0.014);
    k.sphere('furn:plasticBlack', ex, ey, 0.03, 0.03, [1, 1, 1], 8);
  }
  k.cyl('furn:chrome', 0, 0, 0.09, 0.025, 0.3, 10);
  k.cyl('furn:black', 0, 0, 0.36, 0.06, 0.06, 10, 0.1);
  k.cushion(seatMat, 0, 0, 0.42, 0.5, 0.48, 0.09, { re: 0.04, rc: 0.1, crown: 0.012 });
  // back: curved spine + mesh pad
  k.tube('furn:black', [[0, 0.17, 0.42], [0, 0.27, 0.5], [0, 0.29, 0.7], [0, 0.26, 0.9]], 0.018, 6, 10);
  k.place(seatMat, cushionGeo(0.46, 0.56, 0.04, { re: 0.02, rc: 0.12, crown: 0.015 }), 0, 0.235, 0.8, { rx: -(HALF - 0.12) });
  for (const s of [-1, 1]) {
    k.tube('furn:black', [[s * 0.2, 0.08, 0.44], [s * 0.28, 0.08, 0.5], [s * 0.28, 0.06, 0.65]], 0.012, 6, 8);
    k.rbox('furn:plasticBlack', s * 0.28, -0.02, 0.645, 0.07, 0.26, 0.03, 0.012, 1);
  }
  k.solid(0, 0.02, 0, 0.5, 0.5, 0.9);
}

/** Bar / counter stool. */
export function stool(k: Kit) {
  const h = num(k.item.h, 26) * 0.0254;
  const m = k.woodV('teak');
  for (let i = 0; i < 4; i++) {
    const a = HALF * i + HALF / 2;
    k.rod('furn:black', [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], [Math.cos(a) * 0.13, Math.sin(a) * 0.13, h - 0.03], 0.011, 8);
  }
  k.tube('furn:black', [0, 1, 2, 3].map((i) => [Math.cos(HALF * i + HALF / 2) * 0.178, Math.sin(HALF * i + HALF / 2) * 0.178, h * 0.3] as [number, number, number]), 0.008, 5, 24, true);
  k.lathe(m, 0, 0, h - 0.04, [[0.001, 0], [0.16, 0], [0.175, 0.012], [0.175, 0.03], [0.165, 0.04], [0.001, 0.04]], 20);
  k.solid(0, 0, 0, 0.3, 0.3, h);
}

/** Teak outdoor / verandah seating with weather cushions. variant: 'chair' | 'sofa' (by width). Back at +y. */
export function outdoorSeat(k: Kit) {
  const { W, D, item: it } = k;
  const frame = k.woodV(wood(it.wood, 'teak'));
  const top = k.woodTop(wood(it.wood, 'teak'), 'y');
  const cush = fab(it.color, 'furn:linenGrey');
  const post = 0.055, seatZ = 0.3, armZ = 0.6, backZ = 0.74;
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - post / 2);
    k.rbox(frame, x, -D / 2 + post / 2, 0, post, post, armZ, 0.008);
    k.rbox(frame, x, D / 2 - post / 2, 0, post, post, backZ, 0.008);
    k.rbox(top, x, 0, armZ, post + 0.03, D, 0.03, 0.008); // flat arm rest
    k.rbox(frame, x, 0, seatZ - 0.07, 0.03, D - 2 * post, 0.07, 0.006);
  }
  k.rbox(frame, 0, -D / 2 + post / 2, seatZ - 0.07, W - 2 * post, 0.03, 0.07, 0.006);
  k.rbox(frame, 0, D / 2 - post / 2, seatZ - 0.07, W - 2 * post, 0.03, 0.07, 0.006);
  k.rbox(frame, 0, D / 2 - post / 2, backZ - 0.07, W - 2 * post, 0.035, 0.07, 0.008);
  // back slats
  const n = Math.max(3, Math.round((W - 2 * post) / 0.11));
  for (let i = 0; i < n; i++) k.box(frame, -W / 2 + post + ((W - 2 * post) * (i + 0.5)) / n, D / 2 - post / 2, seatZ, 0.05, 0.018, backZ - seatZ - 0.07);
  // seat slats
  const ns = Math.max(4, Math.round((D - 2 * post) / 0.09));
  for (let i = 0; i < ns; i++) k.box(top, 0, -D / 2 + post + ((D - 2 * post) * (i + 0.5)) / ns, seatZ - 0.02, W - 2 * post, 0.06, 0.02);
  const seats = Math.max(1, Math.round((W - 2 * post) / 0.62));
  const cw = (W - 2 * post - 0.02) / seats, cd = D - post - 0.14;
  for (let i = 0; i < seats; i++) {
    const x = -(W - 2 * post - 0.02) / 2 + cw * (i + 0.5);
    k.cushion(cush, x, -D / 2 + 0.03 + cd / 2, seatZ, cw - 0.01, cd, 0.12, { re: 0.045, rc: 0.05, crown: 0.015 });
    k.place(cush, cushionGeo(cw - 0.015, 0.36, 0.12, { re: 0.05, rc: 0.06, crown: 0.02 }), x, D / 2 - post - 0.09, seatZ + 0.12 + 0.17, { rx: -(HALF - 0.16) });
  }
  if (it.pillow !== false) k.place(fab(it.pillow, 'furn:fabricMustard'), cushionGeo(0.38, 0.38, 0.1, { re: 0.045, rc: 0.05, crown: 0.03, crownB: 0.03 }), -W / 2 + post + 0.2, D / 2 - post - 0.2, seatZ + 0.12 + 0.17, { rx: -(HALF - 0.4), rz: -0.2 });
  k.solid(0, 0, 0, W - 0.08, D - 0.08, 0.7);
}

/** Bench: solid wood slab on black metal legs, optional seat pad. W = length. */
export function bench(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'teak');
  const h = num(it.h, 17.5) * 0.0254;
  k.rbox(k.woodTop(w, 'x'), 0, 0, h - 0.05, W, D, 0.05, 0.01);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.12);
    k.tube('furn:black', [[x, -D / 2 + 0.04, 0.008], [x, -D / 2 + 0.04, h - 0.058], [x, D / 2 - 0.04, h - 0.058], [x, D / 2 - 0.04, 0.008]], 0.012, 5, 3, false);
    k.box('furn:black', x, 0, 0, 0.03, D - 0.05, 0.012);
  }
  if (flag(it.pad)) k.cushion(fab(it.color, 'furn:linenBeige'), 0, 0, h, W - 0.04, D - 0.03, 0.05, { re: 0.022, rc: 0.03, crown: 0.008 });
  k.solid(0, 0, 0, W - 0.06, D - 0.04, h);
}

/** Built-in window seat: storage base with drawer fronts, long seat pad and scatter cushions. Back (+y) = window side. */
export function baySeat(k: Kit) {
  const { W, D, item: it } = k;
  const baseH = num(it.h, 17) * 0.0254;
  const w = wood(it.wood, 'oak');
  k.box('furn:shadow', 0, 0.01, 0, W - 0.004, D - 0.02, 0.07);
  k.box(k.woodV(w), 0, 0, 0.07, W, D, baseH - 0.07 - 0.02);
  k.rbox(k.woodTop(w, 'x'), 0, -0.008, baseH - 0.02, W, D + 0.016, 0.02, 0.004);
  const n = Math.max(2, Math.round(W / 0.62));
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (W * (i + 0.5)) / n;
    k.rbox(k.woodH(w), x, -D / 2 - 0.009, 0.085, W / n - 0.006, 0.018, baseH - 0.115, 0.003);
    k.rbox('furn:black', x, -D / 2 - 0.024, baseH - 0.075, 0.14, 0.012, 0.012, 0.004);
  }
  const pad = fab(it.color, 'furn:linenBeige');
  const half = W / 2;
  for (const s of [-1, 1]) k.cushion(pad, (s * half) / 2, 0, baseH, half - 0.008, D - 0.01, 0.085, { re: 0.035, rc: 0.03, crown: 0.012 });
  const cols = (it.pillows as string[] | undefined) ?? ['furn:fabricSage', 'furn:fabricMustard', 'furn:boucleIvory'];
  cols.forEach((c, i) => {
    const s = i % 2 === 0 ? -1 : 1;
    const x = s * (half - 0.2 - Math.floor(i / 2) * 0.33);
    // lean against the side reveal of the bay
    k.place(fab(c, 'furn:fabricSage'), cushionGeo(0.4, 0.4, 0.1, { re: 0.045, rc: 0.05, crown: 0.03, crownB: 0.03 }), x, D / 2 - 0.1, baseH + 0.085 + 0.19, { rx: -(HALF - 0.2), rz: s * -0.5 * (i < 2 ? 1 : 0.3) });
  });
  k.solid(0, 0, 0, W - 0.04, D, baseH + 0.08);
}

export const seatingBuilders = { sofa, armchair: sofa, pouf, dining_chair: diningChair, office_chair: officeChair, stool, outdoor_chair: outdoorSeat, outdoor_sofa: outdoorSeat, bench, bay_seat: baySeat };
