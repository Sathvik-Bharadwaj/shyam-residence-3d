// Tables & case goods for living areas: coffee / side / dining tables, desks, consoles, TV wall, bookshelves.
import { Kit, fab, flag, num, str, wood } from './kit';
import { chairAt, officeChair } from './seating';
import { bookRow, bookStack, bowl, keyboard, laptop, monitor, photoFrame, smallPlant, tableLamp, tray, vase } from './props';

/** round slab with a softened edge */
function disc(k: Kit, mat: string, x: number, y: number, z0: number, r: number, t: number, seg = 28) {
  const e = Math.min(t * 0.35, 0.008);
  k.lathe(mat, x, y, z0, [[0.001, 0], [r - e, 0], [r, e], [r, t - e], [r - e, t], [0.001, t]], seg);
}

export function coffeeTable(k: Kit) {
  const { W, D, item: it } = k;
  const variant = str(it.variant, Math.abs(W - D) < 0.15 ? 'nest' : 'rect');
  const w = wood(it.wood, 'walnut');
  const h = num(it.h, 16) * 0.0254;
  if (variant === 'nest' || variant === 'round') {
    // nesting pair: stone-top main table + lower wooden one tucked alongside
    const R = Math.min(W, D) / 2;
    const r1 = variant === 'round' ? R : R * 0.66, x1 = variant === 'round' ? 0 : -R + r1, y1 = variant === 'round' ? 0 : R - r1;
    disc(k, str(it.top, 'furn:marble'), x1, y1, h - 0.025, r1, 0.025);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.5; k.rod('furn:black', [x1 + Math.cos(a) * r1 * 0.78, y1 + Math.sin(a) * r1 * 0.78, 0], [x1 + Math.cos(a) * r1 * 0.6, y1 + Math.sin(a) * r1 * 0.6, h - 0.025], 0.011, 8); }
    k.tube('furn:black', [0, 1, 2].map((i) => { const a = (i / 3) * 6.283 + 0.5; return [x1 + Math.cos(a) * r1 * 0.62, y1 + Math.sin(a) * r1 * 0.62, h - 0.04] as [number, number, number]; }), 0.007, 5, 30, true);
    vase(k, x1 - r1 * 0.2, y1 + r1 * 0.15, h, 0.2, 'furn:ceramicMatte', 'dry', 0.05);
    bookStack(k, x1 + r1 * 0.3, y1 - r1 * 0.3, h, 2, 0.4);
    if (variant === 'nest') {
      const r2 = R * 0.46, x2 = R - r2, y2 = -R + r2, h2 = h * 0.8;
      disc(k, k.woodTop(w), x2, y2, h2 - 0.03, r2, 0.03);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 1.6; k.rod('furn:black', [x2 + Math.cos(a) * r2 * 0.78, y2 + Math.sin(a) * r2 * 0.78, 0], [x2 + Math.cos(a) * r2 * 0.6, y2 + Math.sin(a) * r2 * 0.6, h2 - 0.03], 0.011, 8); }
      bowl(k, x2, y2, h2, 0.1, 'furn:ceramicMatte', true);
      k.solid(x2, y2, 0, r2 * 1.5, r2 * 1.5, h2);
    }
    k.solid(x1, y1, 0, r1 * 1.55, r1 * 1.55, h);
    return;
  }
  // rectangular: timber top, slim metal sled legs, lower slatted shelf
  k.rbox(k.woodTop(w, W >= D ? 'x' : 'y'), 0, 0, h - 0.035, W, D, 0.035, 0.008, 1);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.08);
    k.tube('furn:black', [[x, -D / 2 + 0.05, h - 0.04], [x, -D / 2 + 0.05, 0.01], [x, D / 2 - 0.05, 0.01], [x, D / 2 - 0.05, h - 0.04]], 0.011, 5, 3, false);
  }
  k.rbox(k.woodTop(w, W >= D ? 'x' : 'y'), 0, 0, 0.11, W - 0.2, D - 0.14, 0.018, 0.004, 1);
  tray(k, -W * 0.2, 0, h, 0.14);
  bookStack(k, W * 0.22, -0.02, h, 3, 0.2);
  bookStack(k, 0.05, 0, 0.128, 2, -0.3);
  k.solid(0, 0, 0, W - 0.08, D - 0.08, h);
}

export function sideTable(k: Kit) {
  const { W, D, item: it } = k;
  const R = Math.min(W, D) / 2, h = num(it.h, 21) * 0.0254;
  const top = str(it.top, k.woodTop(wood(it.wood, 'walnut')));
  disc(k, top, 0, 0, h - 0.028, R, 0.028);
  k.cyl('furn:black', 0, 0, 0.012, 0.016, h - 0.04, 10);
  disc(k, 'furn:black', 0, 0, 0, R * 0.62, 0.014, 22);
  const on = str(it.on, 'none');
  if (on === 'lamp') { tableLamp(k, 0, 0.02, h, 0.48, str(it.lampBase, 'furn:ceramicMatte')); }
  else if (on === 'plant') smallPlant(k, 0, 0, h, str(it.species, 'monstera'), Math.min(0.11, R * 0.5), 0.42, 'white');
  else if (on === 'books') { bookStack(k, 0, 0, h, 2, 0.3); }
  k.solid(0, 0, 0, R * 1.5, R * 1.5, h);
}

/** Dining table (footprint = table top) with chairs tucked in. opts: chairs (per long side), ends (bool), top ('marble' | wood), wood. */
export function dining(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'teak');
  const alongX = W >= D;
  const L = Math.max(W, D), S = Math.min(W, D);
  const h = 0.755, tt = 0.04;
  const topMat = it.top === 'marble' ? 'furn:marble' : k.woodTop(w, alongX ? 'x' : 'y');
  k.rbox(topMat, 0, 0, h - tt, W, D, tt, 0.012, 2);
  // legs + aprons
  const lx = W / 2 - 0.09, ly = D / 2 - 0.09;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.rod(k.woodV(w), [sx * (lx + 0.01), sy * (ly + 0.01), 0], [sx * lx, sy * ly, h - tt], 0.022, 10, 0.036);
  k.box(k.woodH(w), 0, ly, h - tt - 0.07, 2 * lx - 0.05, 0.022, 0.07); k.box(k.woodH(w), 0, -ly, h - tt - 0.07, 2 * lx - 0.05, 0.022, 0.07);
  k.box(k.woodH(w), lx, 0, h - tt - 0.07, 0.022, 2 * ly - 0.05, 0.07); k.box(k.woodH(w), -lx, 0, h - tt - 0.07, 0.022, 2 * ly - 0.05, 0.07);
  // chairs
  const n = Math.max(1, Math.round(num(it.chairs, Math.floor((L - 0.25) / 0.56))));
  const frame = k.woodV(w), seat = fab(it.color, 'furn:linenBeige');
  const off = S / 2 + 0.15;
  for (let i = 0; i < n; i++) {
    const a = -L / 2 + 0.14 + ((L - 0.28) * (i + 0.5)) / n;
    if (alongX) { chairAt(k, a, off, 0, frame, seat); chairAt(k, a, -off, Math.PI, frame, seat); }
    else { chairAt(k, off, a, -Math.PI / 2, frame, seat); chairAt(k, -off, a, Math.PI / 2, frame, seat); }
  }
  const ends = flag(it.ends);
  if (ends) {
    const e = L / 2 + 0.15;
    if (alongX) { chairAt(k, e, 0, -Math.PI / 2, frame, seat); chairAt(k, -e, 0, Math.PI / 2, frame, seat); }
    else { chairAt(k, 0, e, 0, frame, seat); chairAt(k, 0, -e, Math.PI, frame, seat); }
  }
  // centrepiece
  if (it.decor !== false) {
    k.box('furn:linenBeige', 0, 0, h, alongX ? L * 0.72 : 0.32, alongX ? 0.32 : L * 0.72, 0.003);
    vase(k, 0, 0, h + 0.003, 0.24, 'furn:ceramicMatte', 'leaf', 0.06);
    const bx = alongX ? L * 0.24 : 0, by = alongX ? 0 : L * 0.24;
    bowl(k, bx, by, h + 0.003, 0.12, 'furn:brass', true);
    tray(k, -bx, -by, h + 0.003, 0.11, 'furn:ceramicMatte');
  }
  const ce = 0.33; // chair proxy reach beyond the top
  k.solid(0, 0, 0, W + (alongX ? (ends ? 2 * ce : 0) : 2 * ce) - 0.06, D + (alongX ? 2 * ce : ends ? 2 * ce : 0) - 0.06, h);
}

/** Work desk. Back (+y) to the wall. opts: chair (bool), setup ('monitor' | 'laptop' | 'none'), wood, drawers (bool). */
export function desk(k: Kit) {
  const { W, D, item: it } = k;
  if (W < 0.75 && D < 0.75) return sideTable(k); // legacy data used tiny "desks" as bedside tables
  const w = wood(it.wood, 'oak');
  const h = 0.75, tt = 0.03;
  k.rbox(k.woodTop(w, 'x'), 0, 0, h - tt, W, D, tt, 0.006, 1);
  const drawers = it.drawers !== false && W >= 1.15;
  // open side: black steel loop leg
  const legX = (s: number) => {
    const x = s * (W / 2 - 0.05);
    k.tube('furn:black', [[x, -D / 2 + 0.05, h - tt], [x, -D / 2 + 0.05, 0.012], [x, D / 2 - 0.05, 0.012], [x, D / 2 - 0.05, h - tt]], 0.013, 5, 3, false);
  };
  if (drawers) {
    const pw = 0.42, px = W / 2 - pw / 2 - 0.02;
    k.box(k.woodV(w), px, 0.01, 0.08, pw, D - 0.06, h - tt - 0.08);
    k.box('furn:shadow', px, 0.01, 0, pw - 0.04, D - 0.1, 0.08);
    for (let i = 0; i < 3; i++) {
      const dz = 0.09 + i * ((h - tt - 0.1) / 3);
      k.rbox(k.woodH(w), px, -D / 2 + 0.03, dz, pw - 0.008, 0.018, (h - tt - 0.1) / 3 - 0.006, 0.003, 1);
      k.rbox('furn:black', px, -D / 2 + 0.017, dz + (h - tt - 0.1) / 3 - 0.045, 0.13, 0.012, 0.01, 0.004, 1);
    }
    legX(-1);
  } else { legX(-1); legX(1); }
  k.box(k.woodH(w), drawers ? -0.2 : 0, D / 2 - 0.04, h - tt - 0.2, W - (drawers ? 0.55 : 0.16), 0.016, 0.2); // modesty rail
  const setup = str(it.setup, 'monitor');
  if (setup === 'monitor') {
    monitor(k, -0.05, D / 2 - 0.16, h, Math.min(0.62, W * 0.5));
    keyboard(k, -0.05, -D / 2 + 0.16, h);
  } else if (setup === 'laptop') laptop(k, -0.05, -0.02, h, 0.08);
  if (setup !== 'none') {
    // desk lamp + pen cup + books
    const lx = -W / 2 + 0.14, ly = D / 2 - 0.12;
    k.cyl('furn:black', lx, ly, h, 0.07, 0.014, 16);
    k.tube('furn:black', [[lx, ly, h + 0.01], [lx, ly + 0.02, h + 0.3], [lx + 0.12, ly - 0.06, h + 0.44]], 0.007, 6, 10);
    k.cyl('furn:black', lx + 0.15, ly - 0.08, h + 0.38, 0.065, 0.07, 14, 0.03, { rx: -0.5, rz: 0.6 });
    k.cyl('furn:ceramicMatte', W / 2 - 0.12, D / 2 - 0.1, h, 0.035, 0.09, 12);
    bookStack(k, W / 2 - 0.2, -0.02, h, 2, 0.15);
  }
  if (flag(it.chair)) chairForDesk(k, drawers ? -0.2 : 0, -D / 2 - 0.22);
  k.solid(0, 0, 0, W - 0.06, D - 0.06, h);
}

/** office chair drawn in the desk's frame (so one item carries both) */
function chairForDesk(k: Kit, x: number, y: number) {
  // re-use the stand-alone builder through a sub-kit positioned in plan coordinates
  const it = k.item;
  const rot = ((it.rot ?? 0) * Math.PI) / 180;
  const wx = it.x + (x * Math.cos(rot) - y * Math.sin(rot)) / 0.0254, wy = it.y + (x * Math.sin(rot) + y * Math.cos(rot)) / 0.0254;
  const sub = k.sub({ ...it, type: 'office_chair', x: wx, y: wy, w: 24, d: 24, rot: (it.rot ?? 0) + 180 + k.rand(-25, 25) });
  officeChair(sub);
}

/** Entry console / shoe cabinet. variant: 'shoe' (closed cabinet) | 'table' (slim console with drawers). */
export function consoleUnit(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'teak');
  const variant = str(it.variant, 'table');
  const h = num(it.h, variant === 'shoe' ? 38 : 32) * 0.0254;
  if (variant === 'shoe') {
    const leg = 0.12;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.cyl('furn:black', sx * (W / 2 - 0.05), sy * (D / 2 - 0.05), 0, 0.012, leg, 8, 0.016);
    k.box(k.woodV(w), 0, 0.008, leg, W, D - 0.016, h - leg - 0.025);
    k.rbox(k.woodTop(w), 0, 0, h - 0.025, W + 0.01, D + 0.01, 0.025, 0.006, 1);
    const n = Math.max(2, Math.round(W / 0.45));
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + (W * (i + 0.5)) / n;
      k.rbox(k.woodV(w), x, -D / 2 + 0.002, leg + 0.004, W / n - 0.005, 0.02, h - leg - 0.033, 0.003, 1);
      k.rbox('furn:black', x + (i % 2 === 0 ? 1 : -1) * (W / n / 2 - 0.035), -D / 2 - 0.016, leg + (h - leg) * 0.55, 0.012, 0.014, 0.16, 0.004, 1);
    }
  } else {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.rod('furn:black', [sx * (W / 2 - 0.035), sy * (D / 2 - 0.035), 0], [sx * (W / 2 - 0.04), sy * (D / 2 - 0.04), h - 0.14], 0.01, 8, 0.013);
    k.rbox(k.woodH(w), 0, 0, h - 0.15, W, D, 0.15, 0.008, 1);
    const n = Math.max(2, Math.round(W / 0.5));
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + (W * (i + 0.5)) / n;
      k.rbox(k.woodH(w), x, -D / 2 - 0.004, h - 0.138, W / n - 0.012, 0.012, 0.11, 0.003, 1);
      k.sphere('furn:brass', x, -D / 2 - 0.018, h - 0.083, 0.011, [1, 1, 1], 8);
    }
  }
  if (it.decor !== false) {
    vase(k, -W * 0.3, 0.02, h, 0.3, 'furn:ceramicMatte', 'dry', 0.065);
    tray(k, W * 0.05, 0, h, 0.11);
    if (W > 0.9) photoFrame(k, W * 0.32, D * 0.15, h, -0.3);
    if (W > 1.1) bookStack(k, W * 0.3, -D * 0.12, h, 2, 0.2);
  }
  k.solid(0, 0, 0, W - 0.04, D - 0.04, h);
}

/** TV wall: low media console against the wall (+y) with a wall-mounted TV; optional timber slat panel behind. */
export function tvUnit(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'walnut');
  const float = 0.2, ch = 0.34;
  const wallY = D / 2;
  // console (floating, shadow gap to the floor)
  k.box(k.woodV(w), 0, 0.006, float, W, D - 0.012, ch - 0.022);
  k.rbox(k.woodTop(w), 0, 0, float + ch - 0.022, W + 0.006, D + 0.006, 0.022, 0.005, 1);
  const n = Math.max(2, Math.round(W / 0.6));
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (W * (i + 0.5)) / n;
    k.rbox(k.woodH(w), x, -D / 2 + 0.002, float + 0.004, W / n - 0.005, 0.02, ch - 0.03, 0.003, 1);
    k.box('furn:black', x, -D / 2 - 0.009, float + ch - 0.05, W / n * 0.35, 0.004, 0.008);
  }
  // TV
  const tvW = Math.min(num(it.tv, 55) * 0.0254 * 0.872, W * 0.82), tvH = tvW * 0.5625 + 0.012;
  const tvZ = num(it.tvZ, 0) * 0.0254 || float + ch + 0.24;
  const panel = flag(it.panel);
  const py = panel ? wallY - 0.035 : wallY;
  if (panel) {
    const pw = Math.min(W, tvW + 0.7), z0 = 0.0, z1 = num(it.panelH, 94) * 0.0254;
    k.box('furn:shadow', 0, wallY - 0.006, z0, pw, 0.012, z1 - z0);
    const ns = Math.round(pw / 0.045);
    for (let i = 0; i < ns; i++) k.box(k.woodV(w), -pw / 2 + (pw * (i + 0.5)) / ns, wallY - 0.022, z0, (pw / ns) * 0.62, 0.022, z1 - z0);
  }
  k.box('furn:black', 0, py - 0.02, tvZ + tvH * 0.3, 0.3, 0.04, tvH * 0.4); // wall bracket
  k.rbox('furn:plasticBlack', 0, py - 0.052, tvZ, tvW, 0.024, tvH, 0.006, 1);
  k.box('furn:screen', 0, py - 0.0645, tvZ + 0.008, tvW - 0.012, 0.001, tvH - 0.02);
  // soundbar + decor on the console
  k.rbox('furn:fabricCharcoal', 0, 0.02, float + ch, Math.min(0.9, tvW * 0.75), 0.09, 0.06, 0.02, 2);
  if (it.decor !== false) {
    smallPlant(k, -W / 2 + 0.16, 0, float + ch, 'snake', 0.075, 0.36, 'charcoal');
    bookStack(k, W / 2 - 0.28, 0, float + ch, 3, 0.1);
    vase(k, W / 2 - 0.1, 0.02, float + ch, 0.22, 'furn:ceramicMatte', 'none', 0.05);
  }
  k.solid(0, 0, float - 0.05, W - 0.04, D - 0.04, ch + 0.05);
}

/** Open bookshelf, h = overall height (in). opts: doors (bool → closed base cabinet), wood. */
export function bookshelf(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'oak');
  const H = num(it.h, 80) * 0.0254, t = 0.022;
  const doors = flag(it.doors, true);
  k.box('furn:shadow', 0, 0.01, 0, W - 0.02, D - 0.03, 0.06);
  for (const s of [-1, 1]) k.box(k.woodV(w), s * (W / 2 - t / 2), 0, 0.06, t, D, H - 0.06);
  k.box(k.woodV(w), 0, D / 2 - 0.006, 0.06, W - 2 * t, 0.012, H - 0.06);
  k.box(k.woodTop(w), 0, 0, H - t, W - 2 * t, D, t);
  k.box(k.woodTop(w), 0, 0, 0.06, W - 2 * t, D, t);
  const baseH = doors ? 0.72 : 0;
  const bays = Math.max(1, Math.round(W / 0.85));
  for (let b = 1; b < bays; b++) k.box(k.woodV(w), -W / 2 + (W * b) / bays, 0, 0.06, t, D - 0.012, H - 0.06);
  if (doors) {
    k.box(k.woodTop(w), 0, 0, baseH, W - 2 * t, D, t);
    const n = bays * 2;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + t + ((W - 2 * t) * (i + 0.5)) / n;
      k.rbox(k.woodV(w), x, -D / 2 + 0.002, 0.065, (W - 2 * t) / n - 0.004, 0.019, baseH - 0.05, 0.003, 1);
      k.rbox('furn:black', x + (i % 2 === 0 ? 1 : -1) * ((W - 2 * t) / n / 2 - 0.03), -D / 2 - 0.014, baseH - 0.2, 0.01, 0.012, 0.12, 0.004, 1);
    }
  }
  const rows = Math.max(2, Math.round((H - baseH - 0.1) / 0.34));
  const rh = (H - t - baseH - (doors ? t : 0.06)) / rows;
  const z0 = doors ? baseH + t : 0.06 + t;
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * rh;
    if (r > 0) k.box(k.woodTop(w), 0, 0, z - t, W - 2 * t, D - 0.012, t);
    for (let b = 0; b < bays; b++) {
      const x0 = -W / 2 + (W * b) / bays + t, x1 = -W / 2 + (W * (b + 1)) / bays - t;
      const kind = Math.floor(k.rng() * 5);
      const yb = D / 2 - 0.012;
      if (kind <= 1) bookRow(k, x0, x1, yb, z, D, rh - t, k.rand(0.55, 0.95));
      else if (kind === 2) { bookRow(k, x0, x1, yb, z, D, rh - t, 0.45); vase(k, x1 - 0.12, 0, z, Math.min(0.2, rh - 0.08), 'furn:ceramicMatte', 'none', 0.05); }
      else if (kind === 3) { bookStack(k, x0 + 0.16, 0, z, 3, 0.1); photoFrame(k, x1 - 0.14, 0.03, z, -0.25, 0.12, Math.min(0.17, rh - 0.08)); }
      else { smallPlant(k, (x0 + x1) / 2 - 0.1, 0, z, 'snake', 0.055, Math.min(0.2, rh - 0.14), 'white'); bookRow(k, (x0 + x1) / 2 + 0.02, x1, yb, z, D, rh - t, 0.8); }
    }
  }
  k.solid(0, 0, 0, W - 0.02, D - 0.02, Math.min(H, 2.1));
}

/** Floating wall shelves with a few books / objects. z (in) = height of the lowest shelf, count, gap (in). */
export function wallShelf(k: Kit) {
  const { W, D, item: it } = k;
  const w = wood(it.wood, 'oak');
  const n = Math.max(1, Math.round(num(it.count, 2))), gap = num(it.gap, 14) * 0.0254;
  for (let i = 0; i < n; i++) {
    const z = i * gap;
    k.rbox(k.woodTop(w), 0, 0, z, W, D, 0.03, 0.005, 1);
    if (i % 2 === 0) { bookRow(k, -W / 2 + 0.04, W * 0.1, D / 2 - 0.01, z + 0.03, D, gap - 0.04, 0.9); vase(k, W * 0.32, 0, z + 0.03, 0.16, 'furn:ceramicMatte', 'none', 0.045); }
    else { smallPlant(k, -W * 0.3, 0, z + 0.03, 'fern', 0.05, 0.16, 'white'); bookStack(k, W * 0.1, 0, z + 0.03, 3, 0.1); photoFrame(k, W * 0.36, 0.02, z + 0.03, -0.2); }
  }
}

export const tableBuilders = { coffee_table: coffeeTable, side_table: sideTable, dining, desk, console: consoleUnit, tv_unit: tvUnit, bookshelf, wall_shelf: wallShelf };
