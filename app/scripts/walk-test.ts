// Walk-through regression suite (headless: builds the house under node and drives the physics / doors / lift).
//   npx tsx scripts/walk-test.ts [--verbose] [--no-context]
// Exit code 0 = all checks passed.
//
// Every simulated step is checked against invariants that are computed from the PLAN DATA, independently of the
// collision meshes the physics uses:
//   · the body never crosses a wall / window / closed door / closed gate / railing line,
//   · its centre never comes closer to a wall's solid than its radius,
//   · it is never inside a stair's mass (entered from the side or from below),
//   · it is never in the lift shaft unless it stands in the cabin,
//   · it never drops below the floor it is on (except down a stair).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type * as THREE from 'three';
import { buildBuilding, liftDoorSide } from '../src/geometry/build';
import { WallFrame } from '../src/geometry/core';
import { createSim } from '../src/scene/interact/runtime';
import type { OpState } from '../src/scene/interact/ops';
import { BODY, makeBody, RADIUS, RUN, STEP_UP, WALK, type Body } from '../src/scene/walkPhysics';
import type { FloorData, Opening, Pt } from '../src/types';
import { K, pointInPoly, polyBBox, polyLabelPoint } from '../src/units';

const VERBOSE = process.argv.includes('--verbose');
const dataDir = fileURLToPath(new URL('../../data/', import.meta.url));
const floors: FloorData[] = ['ground', 'first', 'second', 'terrace'].filter((id) => existsSync(dataDir + id + '.json'))
  .map((id) => JSON.parse(readFileSync(dataDir + id + '.json', 'utf8')));
floors.sort((a, b) => a.elevation - b.elevation);

const b = buildBuilding(floors);
let ctxMod: { getContextCollision?: () => THREE.BufferGeometry | null; SITE_GROUND_Y?: number } | null = null;
let ctxNote = 'not loaded';
if (!process.argv.includes('--no-context')) {
  try { ctxMod = await import('../src/context/index'); ctxNote = 'loaded'; } catch (e) { ctxNote = 'unavailable under node (' + String((e as Error).message).slice(0, 60) + ')'; }
}
const sim = createSim(b, {
  groundY: ctxMod?.SITE_GROUND_Y ?? -0.038,
  context: ctxMod?.getContextCollision ? () => ctxMod!.getContextCollision!() : undefined,
});
const w = sim.world;
const GY = w.groundPlane;
const elev = b.floors.map((f) => f.elevation);

// ------------------------------------------------------------------ bookkeeping
interface Group { name: string; checks: number; fails: string[] }
const groups: Group[] = [];
let cur: Group = { name: '', checks: 0, fails: [] };
const group = (name: string) => { cur = { name, checks: 0, fails: [] }; groups.push(cur); };
const check = (ok: boolean, msg: string) => { cur.checks++; if (!ok && cur.fails.length < 400) cur.fails.push(msg); return ok; };
let steps = 0, stepTime = 0;

const inch = (m: number) => (m / K).toFixed(1);
const at = (bd: Body) => `(${inch(bd.x)}, ${inch(-bd.z)}) feet ${inch(bd.feet)}"`;

function resetWorld() {
  for (const s of sim.ops.list) s.set(0);
  sim.lift?.jump(0, false);
}

// ------------------------------------------------------------------ plan-data invariants
interface Gap { u0: number; u1: number; pass: () => boolean }
interface Seg {
  id: string; kind: 'wall' | 'rail' | 'gate';
  ax: number; ay: number; ux: number; uy: number; L: number; t: number; // plan metres (y north)
  z0: (u: number) => number; z1: (u: number) => number; gaps: Gap[];
}
const segs: Seg[] = [];
const opOf = (id: string) => sim.ops.byId.get(id) ?? null;

interface OpInfo { op: OpState; c: Pt; n: Pt; t: Pt; width: number; thick: number; elev: number; landing: number; floor: number }
const opInfo = new Map<string, OpInfo>();
interface WinInfo { id: string; c: Pt; n: Pt; elev: number; sill: number; thick: number }
const windows: WinInfo[] = [];

floors.forEach((f, fi) => {
  const fullH = b.floors[fi].top / K - f.elevation;
  const liftBox = f.lift?.poly?.length ? polyBBox(f.lift.poly) : null;
  const byWall = new Map<string, Opening[]>();
  for (const o of f.openings ?? []) { const a = byWall.get(o.wall) ?? []; a.push(o); byWall.set(o.wall, a); }
  for (const wall of f.walls ?? []) {
    const L = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (L < 0.5) continue;
    const z0in = wall.z ?? 0;
    const H = wall.h ?? (wall.kind === 'parapet' || wall.kind === 'low' ? 36 : fullH - z0in);
    const ux = (wall.b[0] - wall.a[0]) / L, uy = (wall.b[1] - wall.a[1]) / L;
    const zA = (f.elevation + z0in) * K, zB = (f.elevation + z0in + H) * K;
    const gaps: Gap[] = [];
    for (const o of byWall.get(wall.id) ?? []) {
      const id = `${f.id}:${o.id}`;
      const op = opOf(id);
      const tag = (o.tag ?? o.name ?? '').toUpperCase();
      const u0 = (o.at - o.width / 2) * K, u1 = (o.at + o.width / 2) * K;
      const c: Pt = [(wall.a[0] + ux * o.at) * K, (wall.a[1] + uy * o.at) * K];
      const n: Pt = [-uy, ux];
      if (op) {
        gaps.push({ u0, u1, pass: () => op.open > 0.9 });
        const fr = new WallFrame(wall, f.elevation);
        opInfo.set(id, { op, c, n, t: [ux, uy], width: o.width * K, thick: wall.t * K, elev: f.elevation * K, landing: liftDoorSide(liftBox, wall, fr, o), floor: fi });
      } else if (o.type === 'opening' || tag.includes('GATE')) {
        if ((o.sill ?? 0) * K <= STEP_UP) gaps.push({ u0, u1, pass: () => true });
      } else {
        gaps.push({ u0, u1, pass: () => false }); // glazing: a gap in the masonry, never passable
        if ((o.sill ?? 0) * K < BODY - 0.1) windows.push({ id, c, n, elev: f.elevation * K, sill: (o.sill ?? 0) * K, thick: wall.t * K });
      }
    }
    segs.push({ id: `${f.id}:${wall.id}`, kind: 'wall', ax: wall.a[0] * K, ay: wall.a[1] * K, ux, uy, L: L * K, t: wall.t * K, z0: () => zA, z1: () => zB, gaps });
  }
  (f.railings ?? []).forEach((r, i) => {
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
    if (L < 0.5) return;
    const ux = (r.b[0] - r.a[0]) / L, uy = (r.b[1] - r.a[1]) / L;
    const rz = r as { z?: number; zb?: number; h?: number };
    const za = (f.elevation + (rz.z ?? 0)) * K, zb = (f.elevation + (rz.zb ?? rz.z ?? 0)) * K;
    const isGate = r.kind === 'gate';
    const h = (r.h ?? (isGate ? 100 : 36)) * K;
    const id = isGate ? `${f.id}:gate${i}` : `${f.id}:railing${i}`;
    const op = isGate ? opOf(id) : null;
    const zf = (u: number) => za + ((zb - za) * u) / (L * K);
    segs.push({
      id, kind: isGate ? 'gate' : 'rail', ax: r.a[0] * K, ay: r.a[1] * K, ux, uy, L: L * K, t: 0.06,
      z0: zf, z1: (u) => zf(u) + h, gaps: op ? [{ u0: 0, u1: L * K, pass: () => op.open > 0.9 }] : [],
    });
    if (op) opInfo.set(id, { op, c: [((r.a[0] + r.b[0]) / 2) * K, ((r.a[1] + r.b[1]) / 2) * K], n: [-uy, ux], t: [ux, uy], width: L * K, thick: 0.08, elev: za, landing: 0, floor: fi });
  });
  for (const s of (f.stairs ?? []) as { id: string; guards?: { a: Pt; b: Pt; za: number; zb: number; h?: number }[] }[]) {
    (s.guards ?? []).forEach((g, i) => {
      const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      if (L < 0.5) return;
      const za = (f.elevation + g.za) * K, zb = (f.elevation + g.zb) * K, h = (g.h ?? 36) * K;
      const zf = (u: number) => za + ((zb - za) * u) / (L * K);
      segs.push({ id: `${f.id}:${s.id}:guard${i}`, kind: 'rail', ax: g.a[0] * K, ay: g.a[1] * K, ux: (g.b[0] - g.a[0]) / L, uy: (g.b[1] - g.a[1]) / L, L: L * K, t: 0.06, z0: zf, z1: (u) => zf(u) + h, gaps: [] });
    });
  }
});

// stairs: step rectangles with their top height (world m) + bounding region per storey
interface StepR { x0: number; y0: number; x1: number; y1: number; top: number }
const stepRects: StepR[] = [];
const stairBoxes: { x0: number; y0: number; x1: number; y1: number }[][] = floors.map(() => []);
floors.forEach((f, fi) => {
  for (const s of f.stairs ?? []) {
    let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
    for (const st of s.steps) {
      const bb = polyBBox(st.poly);
      stepRects.push({ x0: bb.minX * K, y0: bb.minY * K, x1: bb.maxX * K, y1: bb.maxY * K, top: (f.elevation + st.top) * K });
      X0 = Math.min(X0, bb.minX); Y0 = Math.min(Y0, bb.minY); X1 = Math.max(X1, bb.maxX); Y1 = Math.max(Y1, bb.maxY);
    }
    stairBoxes[fi].push({ x0: X0 * K, y0: Y0 * K, x1: X1 * K, y1: Y1 * K });
  }
});
const inStairs = (fi: number, X: number, Y: number, m = 0.4) =>
  fi >= 0 && fi < stairBoxes.length && stairBoxes[fi].some((s) => X > s.x0 - m && X < s.x1 + m && Y > s.y0 - m && Y < s.y1 + m);
const liftPoly = floors.find((f) => f.lift?.poly?.length)?.lift?.poly ?? null;
const liftBB = liftPoly ? polyBBox(liftPoly) : null;

/** Returns a description of the first violated invariant for a move (pX,pY) → body, or '' when all hold. */
function violation(bd: Body, pX: number, pY: number): string {
  const X = bd.x, Y = -bd.z, feet = bd.feet;
  if (!Number.isFinite(X) || !Number.isFinite(Y) || !Number.isFinite(feet)) return 'NaN position';
  if (feet < GY - 0.05) return `below the ground (${feet.toFixed(3)})`;
  const lo = feet + STEP_UP + 0.02, hi = feet + BODY - 0.02;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const rx = X - s.ax, ry = Y - s.ay;
    const d2 = s.ux * ry - s.uy * rx;                // signed distance of the new position from the line
    const d1 = s.ux * (pY - s.ay) - s.uy * (pX - s.ax);
    const u = rx * s.ux + ry * s.uy;
    if ((d1 > 0) !== (d2 > 0) && d1 !== 0) {
      const tt = d1 / (d1 - d2);
      const cu = (pX + (X - pX) * tt - s.ax) * s.ux + (pY + (Y - pY) * tt - s.ay) * s.uy;
      if (cu >= 0 && cu <= s.L && lo < s.z1(cu) && hi > s.z0(cu)) {
        let ok = false;
        for (const g of s.gaps) if (cu >= g.u0 && cu <= g.u1 && g.pass()) ok = true;
        if (!ok) return `crossed ${s.kind} ${s.id} at u=${inch(cu)}"`;
      }
    }
    if (s.kind === 'wall' && u >= 0 && u <= s.L && Math.abs(d2) < s.t / 2 + RADIUS - 0.03 && lo < s.z1(u) && hi > s.z0(u)) {
      let inGap = false;
      for (const g of s.gaps) if (u >= g.u0 - 0.01 && u <= g.u1 + 0.01) inGap = true;
      if (!inGap) return `inside wall ${s.id} (centre ${inch(Math.abs(d2))}" from its axis, t=${inch(s.t)}")`;
    }
  }
  for (let i = 0; i < stepRects.length; i++) {
    const r = stepRects[i];
    if (X > r.x0 + 0.02 && X < r.x1 - 0.02 && Y > r.y0 + 0.02 && Y < r.y1 - 0.02 && feet < r.top - 0.03 && feet + BODY > r.top - 0.15)
      return `inside the stair mass (tread top ${inch(r.top)}", feet ${inch(feet)}")`;
  }
  if (liftBB && sim.lift && X > liftBB.minX * K + 0.05 && X < liftBB.maxX * K - 0.05 && Y > liftBB.minY * K + 0.05 && Y < liftBB.maxY * K - 0.05) {
    const inside = sim.lift.contains(bd) || Math.abs(feet - sim.lift.floorY) < 0.05;
    if (!inside) return 'in the lift shaft without the cabin';
  }
  const pen = w.penetration(bd.x, bd.z, bd.feet);
  if (pen > 0.02) return `embedded in a solid by ${(pen * 1000).toFixed(0)} mm`;
  return '';
}

function stepBody(bd: Body, dx: number, dz: number, dt: number): string {
  const pX = bd.x, pY = -bd.z;
  const t0 = performance.now();
  const ok = w.step(bd, dx, dz, dt);
  stepTime += performance.now() - t0; steps++;
  if (!ok) return 'left the world';
  return violation(bd, pX, pY);
}

/** Walk towards a plan point (metres). Returns '' on arrival, otherwise why not. `tick` runs once per step. */
function goTo(bd: Body, X: number, Y: number, speed: number, dt: number, opts: { tol?: number; maxT?: number; tick?: () => string } = {}): string {
  const tol = opts.tol ?? 0.06;
  const d0 = Math.hypot(X - bd.x, -Y - bd.z);
  const maxT = opts.maxT ?? d0 / speed * 1.6 + 1.5;
  for (let t = 0; t < maxT; t += dt) {
    const dx = X - bd.x, dz = -Y - bd.z, d = Math.hypot(dx, dz);
    if (d < tol) return '';
    const v = Math.min(speed * dt, d);
    const bad = stepBody(bd, (dx / d) * v, (dz / d) * v, dt);
    if (bad) return bad;
    if (opts.tick) { const e = opts.tick(); if (e) return e; }
  }
  return `did not arrive (stopped at ${at(bd)}, ${Math.hypot(X - bd.x, -Y - bd.z).toFixed(2)} m short)`;
}

/** Can the body move at least 12 cm in some direction? */
function canMove(bd: Body): boolean {
  const t: Body = { ...bd };
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    t.x = bd.x; t.z = bd.z; t.feet = bd.feet; t.vy = 0; t.grounded = bd.grounded;
    for (let k = 0; k < 6; k++) w.step(t, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 1 / 20);
    if (Math.hypot(t.x - bd.x, t.z - bd.z) > 0.12) return true;
  }
  return false;
}
const tickOps = (bd: Body | null, dt: number) => sim.update(dt, bd);
function settle(bd: Body | null, seconds: number, until?: () => boolean, dt = 1 / 30) {
  for (let t = 0; t < seconds; t += dt) { tickOps(bd, dt); if (bd) w.step(bd, 0, 0, dt); if (until?.()) return true; }
  return until ? until() : true;
}

// ================================================================== (a) stairs
group('a. stairs: every flight up and down, walk + run, dt 1/60 + 1/20');
{
  const all: { name: string; start: Pt; via: Pt[]; from: number; to: number }[] = [
    { name: 'ground → first', start: [30, 429], via: [[156, 429], [156, 393], [30, 393]], from: 0, to: 1 },
    { name: 'first → second', start: [280, 359], via: [[358, 359], [358, 240], [266, 238]], from: 1, to: 2 },
    { name: 'second → terrace', start: [280, 359], via: [[357.5, 359], [357.5, 240], [266, 238]], from: 2, to: 3 },
  ];
  const flights = all.filter((f) => f.to < elev.length);
  for (const fl of flights) for (const speed of [WALK, RUN]) for (const dt of [1 / 60, 1 / 20]) {
    resetWorld();
    const tag = `${fl.name} @ ${speed === WALK ? 'walk' : 'run'} dt=1/${Math.round(1 / dt)}`;
    const bd = makeBody();
    w.place(bd, fl.start[0] * K, -fl.start[1] * K, elev[fl.from]);
    let worstJump = 0, last = bd.feet, lx = bd.x, lz = bd.z, air = 0;
    const tick = () => {
      const run = Math.hypot(bd.x - lx, bd.z - lz);
      const jump = Math.abs(bd.feet - last) - 0.75 * run;
      worstJump = Math.max(worstJump, jump);
      if (!bd.grounded) air++;
      last = bd.feet; lx = bd.x; lz = bd.z;
      return '';
    };
    let err = '';
    for (const [x, y] of fl.via) { err = goTo(bd, x * K, y * K, speed, dt, { tick }); if (err) break; }
    check(!err, `${tag} up: ${err}`);
    check(Math.abs(bd.feet - elev[fl.to]) < 0.012, `${tag} up: ends at ${at(bd)}, expected ${inch(elev[fl.to])}"`);
    const back = [...fl.via.slice(0, -1).reverse(), fl.start];
    if (!err) {
      for (const [x, y] of back) { err = goTo(bd, x * K, y * K, speed, dt, { tick }); if (err) break; }
      check(!err, `${tag} down: ${err}`);
      check(Math.abs(bd.feet - elev[fl.from]) < 0.012, `${tag} down: ends at ${at(bd)}, expected ${inch(elev[fl.from])}"`);
    }
    check(worstJump < 0.02, `${tag}: camera would jolt — feet moved ${(worstJump * 1000).toFixed(0)} mm more than the stair slope allows in one step`);
    check(air === 0, `${tag}: lost contact with the treads for ${air} steps`);
  }
}

// ================================================================== (b) fuzz per room, everything closed
group('b. fuzz: every room, 64 directions × 4 s at run speed, dt 1/20 (all doors closed)');
const roomsLeft: string[] = [];
let stuckChecks = 0;
const stuck: string[] = [];
{
  const DT = 1 / 20, T = 4, DIRS = 64;
  b.floors.forEach((fb, fi) => {
    for (const r of fb.rooms) {
      if (/^LIFT$/i.test(r.room.name.trim())) continue;
      const [cx, cy] = polyLabelPoint(r.room.poly);
      resetWorld();
      const probe = makeBody();
      if (!w.place(probe, cx * K, -cy * K, elev[fi]) || Math.abs(probe.feet - elev[fi]) > 0.5) {
        // the room centre is over a void / not standable (e.g. a room drawn over the stair well): nothing to test
        if (VERBOSE) console.log(`   (skip ${fb.id}/${r.room.name}: centre not standable → ${at(probe)})`);
        continue;
      }
      let left = false;
      for (let d = 0; d < DIRS; d++) {
        const a = (d / DIRS) * Math.PI * 2;
        const bd = makeBody(probe.x, probe.z, probe.feet);
        let cf = fi, err = '';
        for (let t = 0; t < T && !err; t += DT) {
          err = stepBody(bd, Math.cos(a) * RUN * DT, Math.sin(a) * RUN * DT, DT);
          const X = bd.x, Y = -bd.z;
          const below = inStairs(cf - 1, X, Y);
          if (below && cf > 0 && bd.feet <= elev[cf - 1] + 0.02) cf--;
          else if (inStairs(cf, X, Y) && cf + 1 < elev.length && bd.feet >= elev[cf + 1] - 0.02) cf++;
          const floorY = cf === 0 ? Math.min(elev[0], GY) : elev[cf];
          if (!err && bd.feet < floorY - 0.03 && !below) err = `dropped below the floor (${at(bd)}, floor ${inch(floorY)}")`;
          if (!left && !pointInPoly(X / K, Y / K, r.room.poly)) left = true;
        }
        check(!err, `${fb.id}/${r.room.name} dir ${d}: ${err} — at ${at(bd)}`);
        stuckChecks++;
        if (!canMove(bd)) stuck.push(`${fb.id}/${r.room.name} dir ${d}: stuck at ${at(bd)}`);
      }
      if (left) roomsLeft.push(`${fb.id}/${r.room.name}`);
    }
  });
}

// ================================================================== (b2) random walk with every door open
group('b2. random walk: 40 s per room at run speed with every door, gate and shutter open, dt 1/20');
{
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const DT = 1 / 20;
  b.floors.forEach((fb, fi) => {
    for (const r of fb.rooms) {
      if (/^LIFT$/i.test(r.room.name.trim())) continue;
      resetWorld();
      for (const s of sim.ops.list) if (!s.managed) s.set(1);
      const [cx, cy] = polyLabelPoint(r.room.poly);
      const bd = makeBody();
      if (!w.place(bd, cx * K, -cy * K, elev[fi]) || Math.abs(bd.feet - elev[fi]) > 0.5) continue;
      let a = rnd() * Math.PI * 2, err = '', cf = fi;
      for (let t = 0, n = 0; t < 40 && !err; t += DT, n++) {
        if (n % 12 === 0) a += (rnd() - 0.5) * 2.6;
        err = stepBody(bd, Math.cos(a) * RUN * DT, Math.sin(a) * RUN * DT, DT);
        const X = bd.x, Y = -bd.z;
        const below = inStairs(cf - 1, X, Y);
        if (below && cf > 0 && bd.feet <= elev[cf - 1] + 0.02) cf--;
        else if (inStairs(cf, X, Y) && cf + 1 < elev.length && bd.feet >= elev[cf + 1] - 0.02) cf++;
        const floorY = cf === 0 ? Math.min(elev[0], GY) : elev[cf];
        if (!err && bd.feet < floorY - 0.03 && !below) err = `dropped below the floor (floor ${inch(floorY)}")`;
      }
      check(!err, `${fb.id}/${r.room.name}: ${err} — at ${at(bd)}`);
      stuckChecks++;
      if (!canMove(bd)) stuck.push(`${fb.id}/${r.room.name} (random walk): stuck at ${at(bd)}`);
    }
  });
}

// ================================================================== (c) pushing into closed things
/** Push from `dist` in front of a point towards and past it; the body must stay on its side. */
function pushTest(name: string, c: Pt, n: Pt, side: number, floorY: number, dist: number, half: number): 'ok' | 'skip' | 'fail' {
  const sx = c[0] + n[0] * side * dist, sy = c[1] + n[1] * side * dist;
  const g = w.groundAt(sx, -sy, floorY + STEP_UP);
  if (Math.abs(g - floorY) > 0.2) return 'skip';
  let res: 'ok' | 'skip' | 'fail' = 'ok';
  for (const [speed, dt] of [[RUN, 1 / 20], [WALK, 1 / 60]] as const) for (const ang of [0, 0.6, -0.6]) {
    const bd = makeBody();
    w.place(bd, sx, -sy, g);
    if (Math.hypot(bd.x - sx, bd.z + sy) > 0.45) { if (ang === 0 && speed === RUN) res = 'skip'; continue; } // furniture in the way
    const s0 = Math.sign((bd.x - c[0]) * n[0] + (-bd.z - c[1]) * n[1]) || side;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const dx = -(n[0] * ca - n[1] * sa) * side, dy = -(n[0] * sa + n[1] * ca) * side;
    let err = '', air = 0;
    for (let t = 0; t < 2.5 && !err; t += dt) {
      err = stepBody(bd, dx * speed * dt, -dy * speed * dt, dt);
      const sd = ((bd.x - c[0]) * n[0] + (-bd.z - c[1]) * n[1]) * s0;
      const along = Math.abs((bd.x - c[0]) * -n[1] + (-bd.z - c[1]) * n[0]);
      if (!err && sd < 0 && along < 0.3) err = 'passed through';
      air = bd.grounded ? 0 : air + dt;
      // (sliding along a stair guard down the stair is fine: that stays grounded; so is walking off a ledge that can
      //  only be reached by starting the test on it, once the body is past the end of the railing)
      if (!err && air > 0.25 && along < half + 0.3) err = 'fell';
    }
    if (!check(!err, `${name} (side ${side > 0 ? '+' : '−'}, ${speed === RUN ? 'run' : 'walk'}, ${(ang * 57.3).toFixed(0)}°): ${err} — at ${at(bd)}`)) res = 'fail';
  }
  return res;
}

group('c1. closed doors, sliding doors, lift doors, shutters and gates do not let you through');
const cTested: Record<string, number> = {};
{
  resetWorld();
  for (const [id, info] of opInfo) {
    let n = 0;
    for (const side of info.landing !== 0 ? [info.landing] : [1, -1]) {
      const r = pushTest(`${id} [${info.op.def.kind}]`, info.c, info.n, side, info.elev, info.thick / 2 + 0.7, info.width / 2);
      if (r !== 'skip') n++;
    }
    check(n > 0, `${id}: could not be tested from either side`);
    cTested[info.op.def.kind] = (cTested[info.op.def.kind] ?? 0) + 1;
  }
}
group('c2. windows and fixed glazing are solid');
let winTested = 0;
{
  resetWorld();
  for (const win of windows) {
    let n = 0;
    for (const side of [1, -1]) if (pushTest(`window ${win.id}`, win.c, win.n, side, win.elev, win.thick / 2 + 0.7, 0.5) !== 'skip') n++;
    if (n) winTested++;
  }
  check(winTested > 0, 'no window could be tested');
}
group('c3. railings, balustrades and stair guards hold');
let railTested = 0;
{
  resetWorld();
  sim.setFurniture(false); // (so that no start point is on top of a planter or a tree crown)
  for (const s of segs) {
    if (s.kind !== 'rail') continue;
    const u = s.L / 2;
    const c: Pt = [s.ax + s.ux * u, s.ay + s.uy * u];
    let n = 0;
    for (const side of [1, -1]) if (pushTest(`railing ${s.id}`, c, [-s.uy, s.ux], side, s.z0(u), 0.55, s.L / 2) !== 'skip') n++;
    if (n) railTested++;
  }
  check(railTested > 0, 'no railing could be tested');
  sim.setFurniture(true);
}
group('c4. stairs cannot be entered from the side or from below');
{
  resetWorld();
  let runs = 0;
  floors.forEach((f, fi) => {
    for (const sb of stairBoxes[fi]) {
      const cx = (sb.x0 + sb.x1) / 2, cy = (sb.y0 + sb.y1) / 2;
      const starts: Pt[] = [];
      for (let x = sb.x0 - 0.6; x <= sb.x1 + 0.61; x += 0.4) for (let y = sb.y0 - 0.6; y <= sb.y1 + 0.61; y += 0.4) starts.push([x, y]);
      for (const [sx, sy] of starts) {
        for (const lvl of [fi, fi + 1]) {
          if (lvl >= elev.length) continue;
          const g = w.groundAt(sx, -sy, elev[lvl] + 0.1);
          if (Math.abs(g - elev[lvl]) > 0.06) continue;
          if (w.penetration(sx, -sy, g) > 0.001) continue;
          const dirs: Pt[] = [[cx - sx, cy - sy], [1, 0], [-1, 0], [0, 1], [0, -1]];
          for (const [ddx, ddy] of dirs) {
            const dl = Math.hypot(ddx, ddy);
            if (dl < 0.05) continue;
            const bd = makeBody(sx, -sy, g);
            let err = '', cf = lvl;
            for (let t = 0; t < 2.5 && !err; t += 1 / 20) {
              err = stepBody(bd, (ddx / dl) * RUN / 20, -(ddy / dl) * RUN / 20, 1 / 20);
              const X = bd.x, Y = -bd.z;
              const below = inStairs(cf - 1, X, Y);
              if (below && cf > 0 && bd.feet <= elev[cf - 1] + 0.02) cf--;
              else if (inStairs(cf, X, Y) && cf + 1 < elev.length && bd.feet >= elev[cf + 1] - 0.02) cf++;
              const floorY = cf === 0 ? Math.min(elev[0], GY) : elev[cf];
              // (start points on ledges that cannot be reached on foot may walk off the building: only the well counts)
              if (!err && bd.feet < floorY - 0.03 && !below && X > sb.x0 - 0.5 && X < sb.x1 + 0.5 && Y > sb.y0 - 0.5 && Y < sb.y1 + 0.5) err = 'fell through the stair well';
            }
            runs++;
            check(!err, `${f.id} stair from (${inch(sx)}, ${inch(sy)}) level ${lvl}: ${err} — at ${at(bd)}`);
            stuckChecks++;
            if (!canMove(bd)) stuck.push(`${f.id} stair: stuck at ${at(bd)}`);
          }
        }
      }
    }
  });
  check(runs > 100, `only ${runs} stair-side runs`);
}

// ================================================================== (d) opening things lets you pass
group('d1. opening a door / sliding door / shutter / gate lets you walk through, closing it blocks again');
{
  for (const [id, info] of opInfo) {
    if (info.landing !== 0) continue;
    resetWorld();
    const { op, c, n, t } = info;
    const d = info.thick / 2 + 0.9;
    const bd = makeBody();
    const sides = [1, -1].filter((s) => Math.abs(w.groundAt(c[0] + n[0] * s * d, -(c[1] + n[1] * s * d), info.elev + STEP_UP) - info.elev) < 0.2);
    if (sides.length < 2) { check(op.def.kind !== 'door', `${id}: a hinged door with no floor on one side`); continue; }
    let passed = '', first = '';
    for (const off of [0, 0.25, -0.25]) {
      resetWorld();
      const o: Pt = [c[0] + t[0] * off * info.width, c[1] + t[1] * off * info.width];
      w.place(bd, o[0] + n[0] * d, -(o[1] + n[1] * d), info.elev);
      const side0 = Math.sign((bd.x - c[0]) * n[0] + (-bd.z - c[1]) * n[1]);
      const near: Pt = [bd.x, -bd.z], far: Pt = [o[0] - n[0] * d * side0, o[1] - n[1] * d * side0];
      const tick = () => { tickOps(bd, 1 / 60); return ''; };
      const depth = () => ((bd.x - c[0]) * n[0] + (-bd.z - c[1]) * n[1]) * side0; // > 0 on the side we started from
      /** walk to p; reaching it is not required (shallow balconies, furniture) as long as we end `want` side of the door */
      const cross = (p: Pt, want: number) => {
        const e = goTo(bd, o[0], o[1], WALK, 1 / 60, { tick, tol: 0.1 }) || goTo(bd, p[0], p[1], WALK, 1 / 60, { tick, tol: 0.1 });
        if (e && !e.startsWith('did not arrive')) return e;
        return depth() * want > info.thick / 2 + RADIUS + 0.05 ? '' : (e || 'ended on the wrong side');
      };
      passed = (() => {
        sim.use(op, bd);
        if (!settle(bd, 4, () => op.open === 1)) return `did not open (open=${op.open.toFixed(2)}, blocked=${op.blocked})`;
        let err = cross(far, -1);
        if (err) return `going through: ${err}`;
        err = cross(near, 1);
        if (err) return `coming back: ${err}`;
        const e2 = goTo(bd, near[0], near[1], WALK, 1 / 60, { tick, tol: 0.15 });
        if (e2) return `back to the start: ${e2}`;
        sim.use(op, bd); // close it from where we opened it
        if (!settle(bd, 4, () => op.open === 0)) return `did not close again (open=${op.open.toFixed(2)}, blocked=${op.blocked})`;
        const again = goTo(bd, far[0], far[1], RUN, 1 / 20, { maxT: 2 });
        if (again && !again.startsWith('did not arrive')) return again;
        return depth() > 0 ? '' : `walked through the closed ${op.def.kind}`;
      })();
      if (VERBOSE && passed) console.log(`   (${id} offset ${off}: ${passed})`);
      if (!passed) break;
      first = first || passed;
    }
    if (passed) passed = first;
    check(!passed, `${id} [${op.def.kind}]: ${passed}`);
  }
}
group('d2. doors never push or trap you');
{
  for (const [id, info] of opInfo) {
    const { op, c, n } = info;
    if (op.def.kind !== 'door' && op.def.kind !== 'gate') continue;
    for (const side of [1, -1]) {
      resetWorld();
      const d = info.thick / 2 + 0.42;
      const sx = c[0] + n[0] * side * d, sy = c[1] + n[1] * side * d;
      if (Math.abs(w.groundAt(sx, -sy, info.elev + STEP_UP) - info.elev) > 0.2) continue;
      const bd = makeBody();
      w.place(bd, sx, -sy, info.elev);
      const x0 = bd.x, z0 = bd.z;
      sim.use(op, bd);
      let worst = 0;
      for (let t = 0; t < 4; t += 1 / 30) { tickOps(bd, 1 / 30); w.step(bd, 0, 0, 1 / 30); worst = Math.max(worst, w.penetration(bd.x, bd.z, bd.feet)); }
      check(worst < 0.02, `${id} side ${side}: the opening leaf went ${(worst * 1000).toFixed(0)} mm into a person standing 0.4 m in front of it`);
      check(Math.hypot(bd.x - x0, bd.z - z0) < 0.02, `${id} side ${side}: the opening leaf pushed the person`);
      check(op.open === 1 || op.blocked, `${id} side ${side}: neither opened nor waiting (open=${op.open.toFixed(2)})`);
      check(canMove(bd), `${id} side ${side}: person trapped next to the door at ${at(bd)}`);
      // stand in the doorway and ask it to close: it has to wait
      if (op.open === 1) {
        w.place(bd, c[0], -c[1], info.elev);
        if (Math.hypot(bd.x - c[0], bd.z + c[1]) < 0.2) {
          sim.use(op, bd);
          let w2 = 0;
          for (let t = 0; t < 3; t += 1 / 30) { tickOps(bd, 1 / 30); w.step(bd, 0, 0, 1 / 30); w2 = Math.max(w2, w.penetration(bd.x, bd.z, bd.feet)); }
          check(w2 < 0.02 && op.open > 0, `${id}: closed onto a person standing in the doorway (pen ${(w2 * 1000).toFixed(0)} mm, open=${op.open.toFixed(2)})`);
          check(canMove(bd), `${id}: person trapped in the doorway`);
          bd.x += n[0] * 3; bd.z -= n[1] * 3;
          check(settle(null, 4, () => op.open === 0), `${id}: did not close after the person left`);
        }
      }
    }
  }
}
group('d2b. leaning on a closed door / shutter / gate and pressing E still opens it (it moves away from you)');
{
  for (const [id, info] of opInfo) {
    if (info.landing !== 0) continue;
    const { op, c, n } = info;
    for (const side of [1, -1]) {
      resetWorld();
      const d = info.thick / 2 + 0.6;
      const sx = c[0] + n[0] * side * d, sy = c[1] + n[1] * side * d;
      if (Math.abs(w.groundAt(sx, -sy, info.elev + STEP_UP) - info.elev) > 0.2) continue;
      const bd = makeBody();
      w.place(bd, sx, -sy, info.elev);
      if (Math.hypot(bd.x - sx, bd.z + sy) > 0.3) continue;
      for (let t = 0; t < 1.2; t += 1 / 60) w.step(bd, -n[0] * side * WALK / 60, n[1] * side * WALK / 60, 1 / 60); // walk into it
      sim.use(op, bd);
      let worst = 0;
      for (let t = 0; t < 4; t += 1 / 60) { tickOps(bd, 1 / 60); w.step(bd, 0, 0, 1 / 60); worst = Math.max(worst, w.penetration(bd.x, bd.z, bd.feet)); }
      if (op.def.kind === 'gate' && op.def.parts.length > 2) {
        // the wide bi-fold car gate sweeps its panels to both sides of its line: it must WAIT for someone standing
        // against it (the HUD says "step back"), and carry on by itself once they have stepped clear
        check(op.open === 1 || op.blocked, `${id} side ${side}: neither open nor waiting (open=${op.open.toFixed(2)})`);
        bd.x = c[0] + n[0] * side * 2.0; bd.z = -(c[1] + n[1] * side * 2.0);
        for (let t = 0; t < 5; t += 1 / 60) { tickOps(bd, 1 / 60); w.step(bd, 0, 0, 1 / 60); worst = Math.max(worst, w.penetration(bd.x, bd.z, bd.feet)); }
        check(op.open === 1, `${id} side ${side}: did not finish opening after the person stepped back (open=${op.open.toFixed(2)})`);
      } else check(op.open === 1, `${id} side ${side}: did not open for someone leaning on it (open=${op.open.toFixed(2)}, blocked=${op.blocked})`);
      check(worst < 0.02, `${id} side ${side}: went ${(worst * 1000).toFixed(0)} mm into the person leaning on it`);
    }
  }
}
group('d3. lift: call, ride between all floors, never fall into the shaft');
if (sim.lift) {
  const lift = sim.lift;
  resetWorld();
  const doors = lift.def.floors.map((f) => opInfo.get(f.doorId)!);
  const landing = (k: number): Pt => { const i = doors[k]; return [i.c[0] + i.n[0] * i.landing * (i.thick / 2 + 0.85), i.c[1] + i.n[1] * i.landing * (i.thick / 2 + 0.85)]; };
  const bd = makeBody();
  const p0 = landing(0);
  w.place(bd, p0[0], -p0[1], elev[0]);
  const order = [0, 1, 2, 3, 0, 2, 1, 3, 0].filter((k) => k < lift.def.floors.length);
  let here = 0, err = '';
  // call it to where we stand
  sim.use(doors[0].op, bd);
  check(settle(bd, 30, () => lift.phase === 'idle' && lift.at === 0 && doors[0].op.open === 1), 'ground: lift did not arrive / open after the call');
  for (let i = 1; i < order.length && !err; i++) {
    const to = order[i];
    const tick = () => { tickOps(bd, 1 / 60); return ''; };
    err = goTo(bd, lift.def.x, -lift.def.z, WALK, 1 / 60, { tick, tol: 0.1 });
    if (err) { check(false, `walking into the cabin at ${lift.def.floors[here].name}: ${err}`); break; }
    check(lift.contains(bd), `not inside the cabin after walking in at ${lift.def.floors[here].name} (${at(bd)})`);
    lift.request(to);
    let worstGap = 0, bad = '';
    const arrived = settle(null, 0) && (() => {
      for (let t = 0; t < 40; t += 1 / 60) {
        tickOps(bd, 1 / 60);
        const v = stepBody(bd, 0, 0, 1 / 60);
        if (v && !bad) bad = v;
        worstGap = Math.max(worstGap, Math.abs(bd.feet - lift.floorY));
        if (lift.phase === 'idle' && lift.at === to && doors[to].op.open === 1) return true;
      }
      return false;
    })();
    check(arrived, `ride ${lift.def.floors[here].short} → ${lift.def.floors[to].short}: did not arrive with open doors (phase ${lift.phase}, at ${lift.at})`);
    check(!bad, `ride ${lift.def.floors[here].short} → ${lift.def.floors[to].short}: ${bad}`);
    check(worstGap < 0.03, `ride ${lift.def.floors[here].short} → ${lift.def.floors[to].short}: feet left the cabin floor by ${(worstGap * 1000).toFixed(0)} mm`);
    check(Math.abs(bd.feet - elev[to]) < 0.03, `ride to ${lift.def.floors[to].short}: arrived at ${at(bd)}, floor is ${inch(elev[to])}"`);
    here = to;
    const out = landing(to);
    err = goTo(bd, out[0], out[1], WALK, 1 / 60, { tick, tol: 0.1 });
    check(!err, `walking out at ${lift.def.floors[to].name}: ${err}`);
    check(!lift.contains(bd) && Math.abs(bd.feet - elev[to]) < 0.03, `after walking out at ${lift.def.floors[to].name}: ${at(bd)}`);
    // send the cabin away while standing on the landing, then lean on the closed landing door
    if (!err && i === 2) {
      lift.request(0);
      settle(bd, 30, () => lift.phase === 'idle' && lift.at === 0);
      check(doors[to].op.open === 0, 'landing door stayed open after the cabin left');
      const dn = doors[to];
      let e2 = '';
      for (let t = 0; t < 2 && !e2; t += 1 / 20) e2 = stepBody(bd, -dn.n[0] * dn.landing * RUN / 20, dn.n[1] * dn.landing * RUN / 20, 1 / 20);
      check(!e2, `leaning on the landing door with the cabin away: ${e2}`);
      w.place(bd, out[0], -out[1], elev[to]);
      sim.use(dn.op, bd);
      check(settle(bd, 40, () => lift.phase === 'idle' && lift.at === to && dn.op.open === 1), 'lift did not come back when called');
    }
  }
} else check(false, 'the building has no lift definition');

group('d4. entry tour: road → gate → stair hall → up to the portico → main door → foyer');
{
  resetWorld();
  const bd = makeBody();
  const gate = [...opInfo.values()].filter((i) => i.op.def.kind === 'gate').sort((a, b2) => a.width - b2.width)[0];
  const md = [...opInfo.values()].find((i) => /main/.test(i.op.def.label));
  check(!!gate && !!md, 'gate / main door not found');
  if (gate && md) {
    w.place(bd, b.spawn.pos.x, b.spawn.pos.z, GY);
    check(Math.hypot(bd.x - b.spawn.pos.x, bd.z - b.spawn.pos.z) < 0.5 && canMove(bd), `spawn is blocked (${at(bd)})`);
    const tick = () => { tickOps(bd, 1 / 60); return ''; };
    const out = Math.sign((bd.x - gate.c[0]) * gate.n[0] + (-bd.z - gate.c[1]) * gate.n[1]) || 1;
    const leg = (name: string, X: number, Y: number, speed = WALK) => { const e = goTo(bd, X, Y, speed, 1 / 60, { tick, tol: 0.1 }); check(!e, `${name}: ${e}`); return !e; };
    let ok = leg('spawn → gate', gate.c[0] + gate.n[0] * out * 0.9, gate.c[1] + gate.n[1] * out * 0.9);
    if (ok) {
      const closed = goTo(bd, gate.c[0] - gate.n[0] * out * 0.9, gate.c[1] - gate.n[1] * out * 0.9, WALK, 1 / 60, { maxT: 2 });
      check(closed.startsWith('did not arrive'), `the closed gate did not stop the walker: ${closed || 'walked through'}`);
      ok = leg('back in front of the gate', gate.c[0] + gate.n[0] * out * 0.9, gate.c[1] + gate.n[1] * out * 0.9);
      sim.use(gate.op, bd);
      check(settle(bd, 4, () => gate.op.open === 1), 'gate did not open');
      ok = ok && leg('through the gate', gate.c[0] - gate.n[0] * out * 0.9, gate.c[1] - gate.n[1] * out * 0.9);
    }
    for (const [x, y] of [[30, 429], [156, 429], [156, 393], [36, 393]]) ok = ok && leg(`stair hall → (${x}, ${y})`, x * K, y * K);
    check(Math.abs(bd.feet - elev[1]) < 0.012, `top of the stair: ${at(bd)}`);
    const side = Math.sign((bd.x - md.c[0]) * md.n[0] + (-bd.z - md.c[1]) * md.n[1]) || 1;
    ok = ok && leg('portico → main door', md.c[0] + md.n[0] * side * 0.85, md.c[1] + md.n[1] * side * 0.85);
    if (ok) {
      sim.use(md.op, bd);
      check(settle(bd, 4, () => md.op.open === 1), 'main door did not open');
      ok = leg('through the main door', md.c[0] - md.n[0] * side * 1.2, md.c[1] - md.n[1] * side * 1.2);
      check(Math.abs(bd.feet - elev[1]) < 0.03, `inside the foyer: ${at(bd)}`);
    }
  }
}

// ================================================================== (e) never stuck
group('e. no position where the walker is permanently stuck');
check(stuck.length === 0, `${stuck.length} of ${stuckChecks} end positions could not move in any direction`);
for (const s of stuck.slice(0, 12)) check(false, s);

// ================================================================== performance
group('performance: physics step cost');
// best of 25 batches of a 2000-step stroll through the first floor with every door open (the best batch is the one
// least disturbed by whatever else the machine is doing; the average over the whole suite is printed for reference)
const usPerStep = (stepTime / Math.max(1, steps)) * 1000;
let bestUs = Infinity;
{
  resetWorld();
  for (const s of sim.ops.list) if (!s.managed) s.set(1);
  const fi = Math.min(1, b.floors.length - 1);
  const room = b.floors[fi].rooms.find((r) => /LIVING/i.test(r.room.name)) ?? b.floors[fi].rooms[0];
  const [cx, cy] = polyLabelPoint(room.room.poly);
  const bd = makeBody();
  w.place(bd, cx * K, -cy * K, elev[fi]);
  let a = 0.3;
  for (let batch = 0; batch < 25; batch++) {
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) {
      if (i % 40 === 0) a += 1.1;
      w.step(bd, Math.cos(a) * RUN / 60, Math.sin(a) * RUN / 60, 1 / 60);
    }
    bestUs = Math.min(bestUs, ((performance.now() - t0) / 2000) * 1000);
  }
}
check(bestUs < 250, `physics step costs ${bestUs.toFixed(0)} µs (limit 250 µs = a quarter of a millisecond)`);

// ------------------------------------------------------------------ report
console.log(`walk-test · ${b.floors.length} floors · ${sim.ops.list.length} operables (${Object.entries(cTested).map(([k, v]) => `${v} ${k}`).join(', ')}) · collision ${w.stats.triangles} tris · surroundings ${ctxNote}`);
let failed = 0;
for (const g of groups) {
  const ok = g.fails.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${g.name}  (${g.checks} checks${ok ? '' : `, ${g.fails.length} failed`})`);
  for (const f of g.fails.slice(0, VERBOSE ? 60 : 8)) console.log(`        ✗ ${f}`);
  if (g.fails.length > (VERBOSE ? 60 : 8)) console.log(`        … ${g.fails.length - (VERBOSE ? 60 : 8)} more`);
}
console.log(`      tested: ${winTested}/${windows.length} windows, ${railTested} railing runs, ${steps.toLocaleString('en-US')} physics steps (suite average ${usPerStep.toFixed(0)} µs, best batch ${bestUs.toFixed(0)} µs per step)`);
if (VERBOSE) console.log(`      rooms that can be left with every door closed (open-plan / archways): ${roomsLeft.join(', ')}`);
console.log(failed ? `RESULT: FAIL — ${failed} of ${groups.length} groups failed` : `RESULT: PASS — all ${groups.length} groups passed`);
process.exit(failed ? 1 : 0);
