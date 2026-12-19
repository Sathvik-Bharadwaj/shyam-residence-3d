// Geometry generator: SPEC.md JSON (inches, plan x/y) → merged three.js geometry (metres).
// Plan (x, y, z) → three (X = x, Y = z, Z = −y) × 0.0254.
//
// Besides the render geometry every floor yields
//   · `collision`  — simple solid proxies of everything static a walker must not pass through (walls, columns,
//                    slabs, roofs, stair flights, balustrades, fixed glazing),
//   · `ramps`      — invisible ramps along the stair nosings (the walker's feet follow them: smooth stairs),
//   · `operables`  — doors, sliding doors, lift landing doors, rolling shutters and gates as separate moving parts
//                    (their colliders follow the animation; see src/scene/interact/).
import * as THREE from 'three';
import type { FloorData, Opening, Poly, Pt, Railing, Room, Wall } from '../types';
import { K, polyArea, polyBBox, polyLabelPoint, pointInPoly } from '../units';
import {
  box, Buckets, DEFAULT_LOW_WALL, DEFAULT_ROOF, DEFAULT_SLAB, distPointSeg, extrudePoly, FINISH_OFFSET,
  flatPoly, normalize, w3, WallFrame, type MatKey,
} from './core';
import { buildFacade, type FacadeBuild } from './facade';
import { buildWindow } from './windows';
import { addFurniture, type PartSink } from './furniture';
import { mergePositions } from '../scene/interact/geom';
import type { OperableDef } from '../scene/interact/ops';
import {
  foldingGate, liftCabin, liftLandingDoor, rollingShutter, SHUTTER_HOUSING, slidingDoor, swingDoor, swingGate,
  type LiftDef, type LiftFloor,
} from '../scene/interact/parts';
import { addRailing, buildStair, type StairX } from '../scene/interact/stairs';

export type { AABB, MatKey } from './core';
export { extrudePoly, flatPoly, w3 } from './core';
export type Category = 'structure' | 'glass' | 'furniture' | 'roof' | 'railing';

export interface RoomBuild {
  room: Room;
  floorId: string;
  geometry: THREE.BufferGeometry | null; // null when the room sits over a slab void (stair well, lift)
  finish: string;
  areaSqft: number;
  dims: { w: number; d: number }; // clear bbox in inches
  labelPos: [number, number, number]; // world metres
}

export interface FloorBuild {
  id: string;
  name: string;
  data: FloorData;
  elevation: number; // metres
  top: number; // metres (underside of the slab above / roof)
  groups: Record<Category, Record<MatKey, THREE.BufferGeometry>>;
  rooms: RoomBuild[];
  /** static solids of this storey (world metres, position only, non-indexed) */
  collision: THREE.BufferGeometry | null;
  /** stair ramps (ground only) */
  ramps: THREE.BufferGeometry | null;
  /** moving parts that belong to this storey */
  operables: OperableDef[];
  /** merged simple proxies (world metres, non-indexed) of furniture a walker must not pass through */
  furnitureCollision: THREE.BufferGeometry | null;
  labels: { text: string; pos: [number, number, number] }[];
  warnings: string[];
}

export interface BuildingBuild {
  floors: FloorBuild[];
  facade: FacadeBuild;
  site: Record<MatKey, THREE.BufferGeometry>;
  /** all static solids of the house (structure only — furniture / facade / surroundings are separate layers) */
  collision: THREE.BufferGeometry | null;
  ramps: THREE.BufferGeometry | null;
  operables: OperableDef[];
  lift: LiftDef | null;
  roadLabels: { text: string; pos: [number, number, number] }[];
  bounds: { min: THREE.Vector3; max: THREE.Vector3; center: THREE.Vector3 };
  spawn: { pos: THREE.Vector3; yaw: number; pitch: number };
}

// engine extensions of the frozen SPEC types (all optional)
type SlabX = { poly: Poly; holes?: Poly[]; /** floor plate actually built, when it differs from the outline box */ plate?: Poly };
type RailingX = Railing & { /** base height at b (sloped railing) */ zb?: number; style?: 'glass' | 'bars' };

const wallMat = (w: Wall) =>
  w.kind === 'internal' ? 'wallInt' : w.kind === 'parapet' || w.kind === 'low' ? 'parapet' : 'wallExt';

const FW = 2; // door / window frame face width (in)

/** How far a wall end may grow to fill the corner with the wall it meets: up to that wall's FAR face, never beyond. */
function endExtension(walls: Wall[], wall: Wall, p: Pt, dirx: number, diry: number): number {
  let ext = 0;
  for (const o of walls) {
    if (o === wall) continue;
    if (distPointSeg(p, o.a, o.b) > o.t / 2 + 0.75) continue;
    const ox = o.b[0] - o.a[0], oy = o.b[1] - o.a[1];
    const ol = Math.hypot(ox, oy);
    if (ol < 0.5) continue;
    const nx = -oy / ol, ny = ox / ol;
    const dn = dirx * nx + diry * ny;
    if (Math.abs(dn) < 0.3) continue; // (nearly) parallel walls: nothing to fill
    const q = (p[0] - o.a[0]) * nx + (p[1] - o.a[1]) * ny; // signed offset of this end from o's centreline
    const e = (Math.sign(dn) * (o.t / 2) - q) / dn;        // distance along our direction to o's far face
    ext = Math.max(ext, Math.min(Math.max(e, 0), o.t));
  }
  return ext;
}

// ---------------------------------------------------------------- floor
export function buildFloor(floors: FloorData[], index: number): FloorBuild {
  const f = floors[index];
  const next = floors[index + 1];
  const elevIn = f.elevation;
  const warnings: string[] = [];
  const roofT = f.roof?.[0]?.thickness ?? DEFAULT_ROOF;
  const fullH = next
    ? next.elevation - (next.slabThickness ?? DEFAULT_SLAB) - elevIn
    : f.height - (f.roof?.length ? roofT : 0);

  const structure = new Buckets();
  const glass = new Buckets();
  const furniture = new Buckets();
  const roof = new Buckets();
  const railing = new Buckets();
  const solid: THREE.BufferGeometry[] = [];
  const ramps: THREE.BufferGeometry[] = [];
  const operables: OperableDef[] = [];
  const ctx: OpeningCtx = { f, index, structure, glass, solid, operables, liftBox: f.lift?.poly?.length ? polyBBox(f.lift.poly) : null };

  const walls = f.walls ?? [];
  const wallById = new Map(walls.map((w) => [w.id, w]));
  const openingsByWall = new Map<string, Opening[]>();
  for (const o of f.openings ?? []) {
    if (!wallById.has(o.wall)) { warnings.push(`${f.id}: opening ${o.id} references missing wall ${o.wall}`); continue; }
    const arr = openingsByWall.get(o.wall) ?? [];
    arr.push(o);
    openingsByWall.set(o.wall, arr);
  }

  // ---- walls
  for (const wall of walls) {
    const z0 = wall.z ?? 0;
    const H = wall.h ?? (wall.kind === 'parapet' || wall.kind === 'low' ? DEFAULT_LOW_WALL : fullH - z0);
    const fr = new WallFrame(wall, elevIn + z0);
    if (fr.L < 0.01) continue;
    const ux = (wall.b[0] - wall.a[0]) / fr.L, uy = (wall.b[1] - wall.a[1]) / fr.L;
    // grow the ends into the wall they meet (fills corners / T-junctions), never past its far face
    const extA = endExtension(walls, wall, wall.a, -ux, -uy);
    const extB = endExtension(walls, wall, wall.b, ux, uy);
    const mat = wallMat(wall);

    const ops = (openingsByWall.get(wall.id) ?? [])
      .map((o) => {
        let u0 = o.at - o.width / 2;
        let u1 = o.at + o.width / 2;
        if (u0 < -0.5 || u1 > fr.L + 0.5)
          warnings.push(`${f.id}: opening ${o.id} (${o.tag ?? o.type}) extends beyond wall ${wall.id} (0..${fr.L.toFixed(1)})`);
        u0 = Math.max(0, u0); u1 = Math.min(fr.L, u1);
        return { o, u0, u1, sill: Math.max(0, o.sill ?? 0), head: Math.min(o.head, H) };
      })
      .filter((x) => x.u1 > x.u0 && x.head > x.sill)
      .sort((a, b) => a.u0 - b.u0);

    const piece = (u0: number, u1: number, zz0: number, zz1: number) => {
      if (u1 - u0 < 0.05 || zz1 - zz0 < 0.05) return;
      const su = (u1 - u0) * K, sz = (zz1 - zz0) * K, st = wall.t * K;
      const m = fr.at((u0 + u1) / 2, 0, (zz0 + zz1) / 2);
      structure.add(mat, box(su, sz, st, m));
      solid.push(box(su, sz, st, m));
    };

    // split the wall at every opening edge; in each strip the wall is solid except where an opening cuts it
    // (openings may sit above one another, e.g. a sidelight under a clerestory band)
    const cuts = [-extA, fr.L + extB];
    for (const op of ops) cuts.push(op.u0, op.u1);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const ua = cuts[i], ub = cuts[i + 1];
      if (ub - ua < 0.05) continue;
      const mid = (ua + ub) / 2;
      const spans = ops.filter((op) => op.u0 < mid && op.u1 > mid).map((op) => [op.sill, op.head] as [number, number])
        .sort((a, b) => a[0] - b[0]);
      let z = 0;
      for (const [s, h] of spans) {
        if (s > z) piece(ua, ub, z, s);
        z = Math.max(z, h);
      }
      if (z < H) piece(ua, ub, z, H);
    }
    for (const op of ops) buildOpening(ctx, op.o, op.u0, op.u1, op.sill, op.head, wall, fr);
  }

  // ---- columns
  for (const c of f.columns ?? []) {
    const h = c.h ?? fullH;
    const m = new THREE.Matrix4().setPosition(w3(c.x, c.y, elevIn + h / 2));
    structure.add('column', box(c.w * K, h * K, c.d * K, m));
    solid.push(box(c.w * K, h * K, c.d * K, m));
  }

  // ---- slab (top at floor elevation)
  const slab = f.slab as SlabX | undefined;
  const plate = slab?.plate?.length ? slab.plate : slab?.poly;
  if (plate?.length) {
    const t = f.slabThickness ?? (index === 0 ? 0 : DEFAULT_SLAB);
    const visT = t > 0 ? t : 6; // ground floor: 6" plinth below FFL
    structure.add('slab', extrudePoly(plate, elevIn - visT, elevIn, slab?.holes ?? []));
    solid.push(extrudePoly(plate, elevIn - visT, elevIn, slab?.holes ?? []));
  } else warnings.push(`${f.id}: no slab`);

  // ---- terrace roofs
  for (const r of f.roof ?? []) {
    const top = elevIn + (r.top ?? r.z ?? f.height);
    const t = r.thickness ?? DEFAULT_ROOF;
    roof.add('roof', extrudePoly(r.poly, top - t, top, r.holes ?? []));
    solid.push(extrudePoly(r.poly, top - t, top, r.holes ?? []));
  }

  // ---- stairs (waist-slab flights, landings, balustrades, ramps)
  for (const s of (f.stairs ?? []) as StairX[]) {
    warnings.push(...buildStair(s, elevIn, { structure, railing, solid, ramps }).map((w) => `${f.id}: ${w}`));
  }

  // ---- lift pit floor (ground storey only; the shaft is a void above)
  if (f.lift?.poly?.length && index === 0) {
    structure.add('lift', flatPoly(f.lift.poly, elevIn + FINISH_OFFSET * 2));
  }

  // ---- railings (fixed) and gates (operable)
  (f.railings ?? []).forEach((r0, i) => {
    const r = r0 as RailingX;
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
    if (L < 0.5) return;
    const z = r.z ?? 0;
    if (r.kind === 'gate') {
      const id = `${f.id}:gate${i}`;
      const h = r.h ?? 100;
      // which side of the gate line is the property? (the slab) — gates here swing / fold as noted per gate
      const nx = -(r.b[1] - r.a[1]) / L, ny = (r.b[0] - r.a[0]) / L;
      const mx = (r.a[0] + r.b[0]) / 2, my = (r.a[1] + r.b[1]) / 2;
      const inLeft = plate ? pointInPoly(mx + nx * 30, my + ny * 30, plate) : true;
      if (L <= 84) operables.push(swingGate({ id, floorId: f.id, a: r.a, b: r.b, elev: elevIn + z, h, swingLeft: inLeft, hingeAtB: false }));
      else operables.push(foldingGate({ id, floorId: f.id, a: r.a, b: r.b, elev: elevIn + z, h, foldLeft: !inLeft }));
      return;
    }
    addRailing({ railing, solid }, r.a, r.b, elevIn + z, elevIn + (r.zb ?? z), r.h ?? 36, r.style ?? 'bars');
  });

  // ---- furniture
  const sink: PartSink = (key, g) => furniture.add(key, g);
  const furnCollide: THREE.BufferGeometry[] = [];
  const collide = (g: THREE.BufferGeometry) => { furnCollide.push(g); };
  for (const item of f.furniture ?? []) {
    const ok = addFurniture(item, elevIn, sink, collide);
    if (!ok) warnings.push(`${f.id}: unknown furniture type "${item.type}" (drawn as a box)`);
  }

  // ---- rooms (finish surface; slab holes wholly inside a room are cut out, rooms over a void get no finish)
  const rooms: RoomBuild[] = [];
  const slabHoles = f.slab?.holes ?? [];
  for (const room of f.rooms ?? []) {
    if (!room.poly || room.poly.length < 3) { warnings.push(`${f.id}: room ${room.id} has no polygon`); continue; }
    const finish = room.floor ?? 'tile';
    const [lx, ly] = polyLabelPoint(room.poly);
    const inner = slabHoles.filter((h) => {
      const [hx, hy] = polyLabelPoint(h);
      return h.every(([x, y]) => {
        const d = Math.hypot(hx - x, hy - y) || 1;
        return pointInPoly(x + ((hx - x) / d) * 0.75, y + ((hy - y) / d) * 0.75, room.poly);
      });
    });
    const overVoid = slabHoles.some((h) => !inner.includes(h) && pointInPoly(lx, ly, h));
    let g: THREE.BufferGeometry | null = null;
    if (!overVoid) {
      g = normalize(flatPoly(room.poly, elevIn + FINISH_OFFSET, inner));
      g.computeBoundingSphere();
    }
    const bb = polyBBox(room.poly);
    rooms.push({
      room, floorId: f.id, geometry: g, finish,
      areaSqft: polyArea(room.poly) / 144,
      dims: { w: bb.w, d: bb.d },
      labelPos: w3(lx, ly, elevIn + 40).toArray() as [number, number, number],
    });
  }

  const labels = (f.labels ?? []).map((l) => ({ text: l.text, pos: w3(l.x, l.y, elevIn + 6).toArray() as [number, number, number] }));

  return {
    id: f.id, name: f.name, data: f,
    elevation: elevIn * K,
    top: (elevIn + fullH) * K,
    groups: {
      structure: structure.merge(), glass: glass.merge(), furniture: furniture.merge(),
      roof: roof.merge(), railing: railing.merge(),
    },
    rooms,
    collision: mergePositions(solid),
    ramps: mergePositions(ramps),
    operables,
    furnitureCollision: mergePositions(furnCollide),
    labels, warnings,
  };
}

// ---------------------------------------------------------------- openings
interface OpeningCtx {
  f: FloorData; index: number; structure: Buckets; glass: Buckets; solid: THREE.BufferGeometry[]; operables: OperableDef[];
  liftBox: ReturnType<typeof polyBBox> | null;
}

/** Plan position of a point on a wall. */
const onWall = (w: Wall, fr: WallFrame, u: number): Pt => [w.a[0] + ((w.b[0] - w.a[0]) / fr.L) * u, w.a[1] + ((w.b[1] - w.a[1]) / fr.L) * u];

/** An opening in a wall of the lift shaft is a landing door, whatever it is tagged. Returns +1 / −1 = the side
 *  (of the wall's left normal) the landing is on, or 0 when the opening has nothing to do with the lift. */
export function liftDoorSide(liftBox: ReturnType<typeof polyBBox> | null, wall: Wall, fr: WallFrame, o: Opening): number {
  if (!liftBox) return 0;
  const [px, py] = onWall(wall, fr, o.at);
  const m = wall.t / 2 + 2;
  if (px < liftBox.minX - m || px > liftBox.maxX + m || py < liftBox.minY - m || py > liftBox.maxY + m) return 0;
  const nx = -(wall.b[1] - wall.a[1]) / fr.L, ny = (wall.b[0] - wall.a[0]) / fr.L;
  const cx = (liftBox.minX + liftBox.maxX) / 2, cy = (liftBox.minY + liftBox.maxY) / 2;
  return (cx - px) * nx + (cy - py) * ny > 0 ? -1 : 1;
}

function buildOpening(c: OpeningCtx, o: Opening, u0: number, u1: number, sill: number, head: number, wall: Wall, fr: WallFrame) {
  const { f, structure, glass, solid, operables } = c;
  const w = u1 - u0;
  const tag = (o.tag ?? o.name ?? '').toUpperCase();
  const h = head - sill;
  const uc = (u0 + u1) / 2;
  const zc = (sill + head) / 2;
  const t = wall.t;
  const id = `${f.id}:${o.id}`;
  const addStatic = (geoms: Record<string, THREE.BufferGeometry>, m: THREE.Matrix4) => {
    for (const [k, g] of Object.entries(geoms)) {
      g.applyMatrix4(m);
      (k === 'glass' || k === 'frosted' ? glass : structure).add(k, g);
    }
  };

  const landing = liftDoorSide(c.liftBox, wall, fr, o);
  if (landing !== 0) {
    // stainless architrave on the landing side + centre-opening landing doors + call button
    const v = landing * (t / 2 + 0.15);
    structure.add('liftDoor', box(3 * K, (h + 3) * K, 0.9 * K, fr.at(u0 - 1.5, v, sill + (h + 3) / 2)));
    structure.add('liftDoor', box(3 * K, (h + 3) * K, 0.9 * K, fr.at(u1 + 1.5, v, sill + (h + 3) / 2)));
    structure.add('liftDoor', box(w * K, 3 * K, 0.9 * K, fr.at(uc, v, head + 1.5)));
    structure.add('metal', box(3.4 * K, 7 * K, 0.5 * K, fr.at(u1 + 7, landing * (t / 2 + 0.25), sill + 45)));
    structure.add('metalDark', box(1.1 * K, 1.1 * K, 0.3 * K, fr.at(u1 + 7, landing * (t / 2 + 0.55), sill + 45)));
    operables.push(liftLandingDoor({ id, floorId: f.id, fr, u0, u1, sill, head, t, landingSide: landing, liftFloor: c.index }));
    return;
  }
  if (tag.includes('SHUTTER')) {
    // roller housing under the lintel, side guide channels, and the operable curtain
    const depth = Math.min(t + 4, 10);
    structure.add('frame', box(w * K, SHUTTER_HOUSING * K, depth * K, fr.at(uc, 0, head - SHUTTER_HOUSING / 2)));
    const GW = 2.5;
    structure.add('frame', box(GW * K, (h - SHUTTER_HOUSING) * K, 3.2 * K, fr.at(u0 + GW / 2, 0, sill + (h - SHUTTER_HOUSING) / 2)));
    structure.add('frame', box(GW * K, (h - SHUTTER_HOUSING) * K, 3.2 * K, fr.at(u1 - GW / 2, 0, sill + (h - SHUTTER_HOUSING) / 2)));
    solid.push(box(w * K, SHUTTER_HOUSING * K, depth * K, fr.at(uc, 0, head - SHUTTER_HOUSING / 2)));
    operables.push(rollingShutter({ id, floorId: f.id, fr, u0, u1, sill, head, guideW: GW }));
    return;
  }
  if (o.type === 'opening' || tag.includes('GATE')) return; // open archway (gate leaves come from `railings`)

  if (o.type === 'window' || o.type === 'ventilator') {
    buildWindow({ o, u0, u1, sill, head, wall, fr, structure, glass });
    solid.push(box(w * K, h * K, Math.min(t, 3) * K, fr.at(uc, 0, zc)));
    return;
  }

  const frame = (mat: string, depth: number) => {
    structure.add(mat, box(FW * K, h * K, depth * K, fr.at(u0 + FW / 2, 0, zc)));
    structure.add(mat, box(FW * K, h * K, depth * K, fr.at(u1 - FW / 2, 0, zc)));
    structure.add(mat, box((w - 2 * FW) * K, FW * K, depth * K, fr.at(uc, 0, head - FW / 2)));
  };

  if (o.type === 'sliding' || o.swing === 'sliding') {
    frame('frame', Math.min(t, 4.5));
    structure.add('frame', box((w - 2 * FW) * K, 0.6 * K, Math.min(t, 4.5) * K, fr.at(uc, 0, sill + 0.3))); // floor track
    const { op, fixed } = slidingDoor({ id, floorId: f.id, fr, u0, u1, sill, head, frameW: FW });
    addStatic(fixed.geoms, fixed.matrix);
    const pm = fixed.matrix.clone().multiply(new THREE.Matrix4().setPosition(0, (fixed.ph / 2) * K, 0));
    solid.push(box(fixed.pw * K, fixed.ph * K, 2 * K, pm));
    operables.push(op);
    return;
  }

  // hinged door: timber frame fixed, leaf operable
  const isMain = tag.startsWith('MD');
  frame('doorMain', t + 0.6);
  const swing = o.swing ?? 'in-left';
  operables.push(swingDoor({
    id, floorId: f.id, label: isMain ? 'main door' : 'door', fr, u0, u1, sill, head, t,
    side: swing.startsWith('out') ? -1 : 1, // in = towards +v (left of a→b), out = towards −v
    hinge: swing.endsWith('left') ? 'left' : 'right',
    leaves: o.leaves ?? 1, main: isMain, frameW: FW,
  }));
}

// ---------------------------------------------------------------- lift
const SHORT: Record<string, string> = { ground: 'G', first: '1', second: '2', terrace: 'T' };

function buildLift(floors: FloorData[], built: FloorBuild[]): LiftDef | null {
  const base = floors.find((f) => f.lift?.poly?.length);
  if (!base?.lift) return null;
  const bb = polyBBox(base.lift.poly);
  const cx = (bb.minX + bb.maxX) / 2, cy = (bb.minY + bb.maxY) / 2;
  const stops: LiftFloor[] = [];
  let dir: Pt | null = null;
  floors.forEach((f, i) => {
    const op = built[i].operables.find((o) => o.kind === 'lift');
    if (!op) return;
    stops.push({ id: f.id, name: f.name, short: SHORT[f.id] ?? String(i), y: f.elevation * K, doorId: op.id });
    if (!dir) {
      const dx = op.centre[0] / K - cx, dy = -op.centre[2] / K - cy;
      dir = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
    }
  });
  if (stops.length < 2 || !dir) return null;
  const d = dir as Pt;
  const alongX = d[0] !== 0;
  const shaftW = alongX ? bb.d : bb.w, shaftD = alongX ? bb.w : bb.d;
  // local +z (towards the door) in world XZ is (d.x, −d.y); Ry(θ) maps +z to (sin θ, cos θ)
  const ry = Math.atan2(d[0], -d[1]);
  return {
    x: cx * K, z: -cy * K, ry, halfW: (shaftW / 2) * K, halfD: (shaftD / 2) * K, floors: stops,
    ...liftCabin(shaftW, shaftD),
  };
}

// ---------------------------------------------------------------- building
export function buildBuilding(floors: FloorData[]): BuildingBuild {
  const built = floors.map((_, i) => buildFloor(floors, i));
  const ground = floors[0];

  // bounds from slabs / walls
  const box3 = new THREE.Box3();
  for (const fb of built) {
    for (const g of Object.values(fb.groups.structure)) { g.computeBoundingBox(); if (g.boundingBox) box3.union(g.boundingBox); }
    for (const g of Object.values(fb.groups.roof)) { g.computeBoundingBox(); if (g.boundingBox) box3.union(g.boundingBox); }
  }
  if (box3.isEmpty()) box3.set(new THREE.Vector3(0, 0, -10), new THREE.Vector3(10, 10, 0));
  const center = box3.getCenter(new THREE.Vector3());

  // site
  const site = new Buckets();
  const s = ground?.site;
  const pad = 30 * 12;
  site.add('grass', flatPoly([
    [box3.min.x / K - 2 * pad, (-box3.max.z) / K - 2 * pad],
    [box3.max.x / K + 2 * pad, (-box3.max.z) / K - 2 * pad],
    [box3.max.x / K + 2 * pad, (-box3.min.z) / K + 2 * pad],
    [box3.min.x / K - 2 * pad, (-box3.min.z) / K + 2 * pad],
  ], -1.5));
  const roadLabels: BuildingBuild['roadLabels'] = [];
  if (s?.plot?.length) site.add('plot', flatPoly(s.plot, -1));
  for (const sp of s?.setbackPolys ?? []) site.add('setback', flatPoly(sp, -0.9));
  for (const r of s?.roads ?? []) {
    site.add('road', flatPoly(r.poly, -1.2));
    if (r.name) {
      const [lx, ly] = polyLabelPoint(r.poly);
      // halfway between the road's centroid and its point closest to the building
      const bb = polyBBox(r.poly);
      const qx = Math.min(Math.max(center.x / K, bb.minX), bb.maxX);
      const qy = Math.min(Math.max(-center.z / K, bb.minY), bb.maxY);
      roadLabels.push({ text: r.name, pos: w3((qx + lx) / 2, (qy + ly) / 2, 2).toArray() as [number, number, number] });
    }
  }

  return {
    floors: built,
    facade: buildFacade(floors),
    site: site.merge(),
    collision: mergePositions(built.map((b) => b.collision)),
    ramps: mergePositions(built.map((b) => b.ramps)),
    operables: built.flatMap((b) => b.operables),
    lift: buildLift(floors, built),
    roadLabels,
    bounds: { min: box3.min.clone(), max: box3.max.clone(), center },
    spawn: computeSpawn(ground, box3),
  };
}

/** Spawn on the road in front of the entrance (the pedestrian gate to the stair hall), a few metres back and to
 *  one side, looking at the house. Falls back to the south-west corner when the data has no gate. */
function computeSpawn(ground: FloorData | undefined, box3: THREE.Box3): BuildingBuild['spawn'] {
  const c = box3.getCenter(new THREE.Vector3());
  const look = (pos: THREE.Vector3, tx: number, tz: number) => Math.atan2(-(tx - pos.x), -(tz - pos.z));
  const gates = (ground?.railings ?? []).filter((r) => r.kind === 'gate')
    .map((r) => ({ r, L: Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) }))
    .sort((a, b) => a.L - b.L);
  const g = gates[0]?.r;
  if (!g) {
    const pos = new THREE.Vector3(box3.min.x - 4, 0, box3.max.z + 4);
    return { pos, yaw: look(pos, c.x, c.z), pitch: 0.12 };
  }
  const mx = (g.a[0] + g.b[0]) / 2, my = (g.a[1] + g.b[1]) / 2;
  const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) || 1;
  let nx = -(g.b[1] - g.a[1]) / L, ny = (g.b[0] - g.a[0]) / L;
  const cxIn = c.x / K, cyIn = -c.z / K;
  if ((cxIn - mx) * nx + (cyIn - my) * ny > 0) { nx = -nx; ny = -ny; } // n points away from the house
  // tangent pointing towards the middle of the facade
  let tx = -ny, ty = nx;
  if ((cxIn - mx) * tx + (cyIn - my) * ty < 0) { tx = -tx; ty = -ty; }
  const pos = w3(mx + nx * 250 + tx * 70, my + ny * 250 + ty * 70, 0);
  // look straight at the gate, so walking forward from the spawn leads to the entrance
  const target = w3(mx, my, 0);
  return { pos, yaw: look(pos, target.x, target.z), pitch: 0.2 };
}
