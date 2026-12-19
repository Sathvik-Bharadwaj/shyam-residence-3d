// Geometry generator: SPEC.md JSON (inches, plan x/y) → merged three.js geometry (metres).
// Plan (x, y, z) → three (X = x, Y = z, Z = −y) × 0.0254.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FloorData, Opening, Poly, Pt, Room, Wall } from '../types';
import { K, polyArea, polyBBox, polyLabelPoint, pointInPoly } from '../units';
import { addFurniture, type PartSink } from './furniture';

export type MatKey = string;
export type Category = 'structure' | 'glass' | 'furniture' | 'roof' | 'railing';

export interface AABB { min: [number, number, number]; max: [number, number, number] }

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
  colliders: AABB[];
  walkable: THREE.BufferGeometry | null;
  labels: { text: string; pos: [number, number, number] }[];
  warnings: string[];
}

export interface BuildingBuild {
  floors: FloorBuild[];
  site: Record<MatKey, THREE.BufferGeometry>;
  siteWalkable: THREE.BufferGeometry | null;
  roadLabels: { text: string; pos: [number, number, number] }[];
  bounds: { min: THREE.Vector3; max: THREE.Vector3; center: THREE.Vector3 };
  spawn: { pos: THREE.Vector3; yaw: number };
}

// ---------------------------------------------------------------- helpers
const DEFAULT_SLAB = 5;
const DEFAULT_ROOF = 5;
const DEFAULT_LOW_WALL = 36;
const FINISH_OFFSET = 0.25; // inches above slab top for room finish surfaces

export const w3 = (x: number, y: number, z: number) => new THREE.Vector3(x * K, z * K, -y * K);

function normalize(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  return out;
}

class Buckets {
  private map = new Map<string, THREE.BufferGeometry[]>();
  add(key: MatKey, g: THREE.BufferGeometry) {
    const arr = this.map.get(key) ?? [];
    arr.push(normalize(g));
    this.map.set(key, arr);
  }
  merge(): Record<MatKey, THREE.BufferGeometry> {
    const out: Record<MatKey, THREE.BufferGeometry> = {};
    for (const [k, arr] of this.map) {
      if (!arr.length) continue;
      const m = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
      if (m) {
        m.computeBoundingSphere();
        m.computeBoundingBox();
        out[k] = m;
      }
      if (arr.length > 1) arr.forEach((g) => g.dispose());
    }
    return out;
  }
}

/** Box of world-metre size (sx, sy, sz) transformed by matrix m (box centred at origin before m). */
function box(sx: number, sy: number, sz: number, m: THREE.Matrix4) {
  const g = new THREE.BoxGeometry(Math.max(sx, 1e-4), Math.max(sy, 1e-4), Math.max(sz, 1e-4));
  g.applyMatrix4(m);
  return g;
}

/** Extrude a plan polygon (inches) from z0 to z1 (inches). */
export function extrudePoly(poly: Poly, z0: number, z1: number, holes: Poly[] = []): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x * K, y * K)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x * K, y * K))));
  const depth = Math.max((z1 - z0) * K, 1e-4);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); // (x, y, z) → (x, z, −y)
  g.translate(0, z0 * K, 0);
  return g;
}

/** Flat polygon at height z (inches), facing up. */
export function flatPoly(poly: Poly, z: number, holes: Poly[] = []): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x * K, y * K)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x * K, y * K))));
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, z * K, 0);
  return g;
}

function aabbFromBox(sx: number, sy: number, sz: number, m: THREE.Matrix4): AABB {
  const b = new THREE.Box3(new THREE.Vector3(-sx / 2, -sy / 2, -sz / 2), new THREE.Vector3(sx / 2, sy / 2, sz / 2));
  b.applyMatrix4(m);
  return { min: b.min.toArray() as AABB['min'], max: b.max.toArray() as AABB['max'] };
}

function isAxisAligned(theta: number) {
  const r = ((theta % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  return r < 1e-3 || Math.PI / 2 - r < 1e-3;
}

/** Wall-local frame: u along a→b, v = left normal, z up. Returns world matrix for a local point/rotation. */
class WallFrame {
  readonly L: number;
  readonly theta: number;
  readonly base: THREE.Matrix4;
  constructor(readonly wall: Wall, readonly elev: number) {
    const dx = wall.b[0] - wall.a[0];
    const dy = wall.b[1] - wall.a[1];
    this.L = Math.hypot(dx, dy);
    this.theta = Math.atan2(dy, dx);
    this.base = new THREE.Matrix4()
      .makeRotationY(this.theta)
      .setPosition(w3(wall.a[0], wall.a[1], elev));
  }
  /** Matrix for an object whose centre is at local (u, v, z) inches, rotated `ang` about vertical (local). */
  at(u: number, v: number, z: number, ang = 0) {
    const local = new THREE.Matrix4().makeRotationY(ang).setPosition(u * K, z * K, -v * K);
    return this.base.clone().multiply(local);
  }
  dir(): Pt { return [Math.cos(this.theta), Math.sin(this.theta)]; }
}

function distPointSeg(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

const wallMat = (w: Wall) =>
  w.kind === 'internal' ? 'wallInt' : w.kind === 'parapet' || w.kind === 'low' ? 'parapet' : 'wallExt';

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
  const walk = new Buckets();
  const colliders: AABB[] = [];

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
    // extend ends by t/2 when they meet another wall (fills corners / T-junctions)
    const touches = (p: Pt) =>
      walls.some((o) => o !== wall && distPointSeg(p, o.a, o.b) <= o.t / 2 + 0.75);
    const extA = touches(wall.a) ? wall.t / 2 : 0;
    const extB = touches(wall.b) ? wall.t / 2 : 0;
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
      .filter((x) => x.u1 > x.u0)
      .sort((a, b) => a.u0 - b.u0);

    const piece = (u0: number, u1: number, zz0: number, zz1: number) => {
      if (u1 - u0 < 0.05 || zz1 - zz0 < 0.05) return;
      const su = (u1 - u0) * K, sz = (zz1 - zz0) * K, st = wall.t * K;
      const m = fr.at((u0 + u1) / 2, 0, (zz0 + zz1) / 2);
      structure.add(mat, box(su, sz, st, m));
      if (isAxisAligned(fr.theta)) colliders.push(aabbFromBox(su, sz, st, m));
      else {
        const n = Math.max(1, Math.ceil((u1 - u0) / Math.max(wall.t, 6)));
        const du = (u1 - u0) / n;
        for (let i = 0; i < n; i++)
          colliders.push(aabbFromBox(du * K, sz, st, fr.at(u0 + du * (i + 0.5), 0, (zz0 + zz1) / 2)));
      }
    };

    let cursor = -extA;
    for (const op of ops) {
      piece(cursor, op.u0, 0, H);
      if (op.sill > 0) piece(op.u0, op.u1, 0, op.sill);
      if (op.head < H) piece(op.u0, op.u1, op.head, H);
      cursor = Math.max(cursor, op.u1);
      buildOpening(op.o, op.u0, op.u1, op.sill, op.head, wall, fr, structure, glass, colliders);
    }
    piece(cursor, fr.L + extB, 0, H);
  }

  // ---- columns
  for (const c of f.columns ?? []) {
    const h = c.h ?? fullH;
    const m = new THREE.Matrix4().setPosition(w3(c.x, c.y, elevIn + h / 2));
    structure.add('column', box(c.w * K, h * K, c.d * K, m));
    colliders.push(aabbFromBox(c.w * K, h * K, c.d * K, m));
  }

  // ---- slab (top at floor elevation)
  if (f.slab?.poly?.length) {
    const t = f.slabThickness ?? (index === 0 ? 0 : DEFAULT_SLAB);
    const visT = t > 0 ? t : 6; // ground floor: 6" plinth below FFL, purely visual
    structure.add('slab', extrudePoly(f.slab.poly, elevIn - visT, elevIn, f.slab.holes ?? []));
    walk.add('walk', flatPoly(f.slab.poly, elevIn, f.slab.holes ?? []));
  } else warnings.push(`${f.id}: no slab`);

  // ---- terrace roofs
  for (const r of f.roof ?? []) {
    const top = elevIn + (r.top ?? r.z ?? f.height);
    const t = r.thickness ?? DEFAULT_ROOF;
    roof.add('roof', extrudePoly(r.poly, top - t, top, r.holes ?? []));
    walk.add('walk', flatPoly(r.poly, top, r.holes ?? []));
  }

  // ---- stairs
  for (const s of f.stairs ?? []) {
    for (const st of s.steps) {
      if (st.poly.length < 3 || st.top <= 0) continue;
      structure.add('stair', extrudePoly(st.poly, elevIn, elevIn + st.top));
      walk.add('walk', flatPoly(st.poly, elevIn + st.top));
    }
  }

  // ---- lift (dark pit floor + translucent car volume hint)
  if (f.lift?.poly?.length) {
    structure.add('lift', flatPoly(f.lift.poly, elevIn + FINISH_OFFSET * 2));
  }

  // ---- railings
  for (const r of f.railings ?? []) {
    const h = r.h ?? 36;
    const z = elevIn + (r.z ?? 0);
    const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1];
    const L = Math.hypot(dx, dy);
    if (L < 0.5) continue;
    const theta = Math.atan2(dy, dx);
    const base = new THREE.Matrix4().makeRotationY(theta).setPosition(w3(r.a[0], r.a[1], z));
    const at = (u: number, zz: number) => base.clone().multiply(new THREE.Matrix4().setPosition(u * K, zz * K, 0));
    const n = Math.max(1, Math.ceil(L / 48));
    for (let i = 0; i <= n; i++) railing.add('rail', box(1.5 * K, h * K, 1.5 * K, at((L * i) / n, h / 2)));
    railing.add('rail', box(L * K, 2 * K, 2 * K, at(L / 2, h - 1)));
    railing.add('rail', box(L * K, 1 * K, 1 * K, at(L / 2, h * 0.5)));
    if (r.kind === 'gate') {
      // gates are drawn open-able: vertical bars, no collider (so the walk-through can pass)
      const nb = Math.max(2, Math.floor(L / 5));
      for (let i = 1; i < nb; i++) railing.add('gate', box(0.75 * K, (h - 3) * K, 0.75 * K, at((L * i) / nb, (h - 3) / 2 + 2)));
      railing.add('gate', box(L * K, 1.5 * K, 1.5 * K, at(L / 2, 2)));
      continue;
    }
    railing.add('railGlass', box(L * K, (h - 8) * K, 0.4 * K, at(L / 2, 4 + (h - 8) / 2)));
    const m = at(L / 2, h / 2);
    if (isAxisAligned(theta)) colliders.push(aabbFromBox(L * K, h * K, 4 * K, m));
    else {
      const k = Math.max(1, Math.ceil(L / 6));
      for (let i = 0; i < k; i++) colliders.push(aabbFromBox((L / k) * K, h * K, 4 * K, at((L / k) * (i + 0.5), h / 2)));
    }
  }

  // ---- furniture
  const sink: PartSink = (key, g) => furniture.add(key, g);
  for (const item of f.furniture ?? []) {
    const ok = addFurniture(item, elevIn, sink);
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

  const walkMerged = walk.merge();
  return {
    id: f.id, name: f.name, data: f,
    elevation: elevIn * K,
    top: (elevIn + fullH) * K,
    groups: {
      structure: structure.merge(), glass: glass.merge(), furniture: furniture.merge(),
      roof: roof.merge(), railing: railing.merge(),
    },
    rooms, colliders,
    walkable: walkMerged.walk ?? null,
    labels, warnings,
  };
}

// ---------------------------------------------------------------- openings
function buildOpening(
  o: Opening, u0: number, u1: number, sill: number, head: number, wall: Wall, fr: WallFrame,
  structure: Buckets, glass: Buckets, colliders: AABB[],
) {
  const w = u1 - u0;
  const tag = (o.tag ?? o.name ?? '').toUpperCase();
  if (tag.includes('SHUTTER')) {
    // rolling-shutter housing above the opening (shutter itself shown open)
    structure.add('frame', box(w * K, 8 * K, Math.min(wall.t + 4, 10) * K, fr.at((u0 + u1) / 2, 0, head - 4)));
    return;
  }
  if (o.type === 'opening') return;
  if (tag.includes('LIFT')) {
    // closed stainless lift landing doors (+ collider so nobody walks into the shaft)
    const hh = head - (o.sill ?? 0);
    const m = fr.at((u0 + u1) / 2, 0, (o.sill ?? 0) + hh / 2);
    structure.add('frame', box((w + 4) * K, (hh + 2) * K, (wall.t + 0.6) * K, m));
    structure.add('liftDoor', box(w * K, hh * K, (wall.t + 1) * K, m));
    colliders.push(aabbFromBox(w * K, hh * K, (wall.t + 1) * K, m));
    return;
  }
  const h = head - sill;
  const uc = (u0 + u1) / 2;
  const zc = (sill + head) / 2;
  const t = wall.t;
  const FW = 2; // frame face width (in)

  const frame = (depth: number, withSill: boolean) => {
    structure.add('frame', box(FW * K, h * K, depth * K, fr.at(u0 + FW / 2, 0, zc)));
    structure.add('frame', box(FW * K, h * K, depth * K, fr.at(u1 - FW / 2, 0, zc)));
    structure.add('frame', box(w * K, FW * K, depth * K, fr.at(uc, 0, head - FW / 2)));
    if (withSill) structure.add('frame', box(w * K, FW * K, depth * K, fr.at(uc, 0, sill + FW / 2)));
  };

  if (o.type === 'window' || o.type === 'ventilator') {
    const depth = Math.min(t, 4);
    frame(depth, true);
    if (o.type === 'window' && w > 40) {
      const n = Math.max(1, Math.round(w / 36) - 1);
      for (let i = 1; i <= n; i++)
        structure.add('frame', box(1.5 * K, (h - 2 * FW) * K, depth * K, fr.at(u0 + (w * i) / (n + 1), 0, zc)));
    }
    glass.add(o.type === 'ventilator' ? 'frosted' : 'glass',
      box((w - 2 * FW) * K, (h - 2 * FW) * K, 0.4 * K, fr.at(uc, 0, zc)));
    // window sill stone
    if (o.type === 'window' && sill > 0) structure.add('sillStone', box((w + 4) * K, 1 * K, (t + 2) * K, fr.at(uc, 0, sill - 0.5)));
    return;
  }

  if (o.type === 'sliding' || o.swing === 'sliding') {
    frame(Math.min(t, 4), sill > 0);
    const pw = (w - 2 * FW) / 2 + 2;
    const ph = h - 2 * FW;
    const offs = [-0.9, 0.9];
    [u0 + FW + pw / 2, u1 - FW - pw / 2].forEach((pu, i) => {
      glass.add('glass', box((pw - 3) * K, (ph - 3) * K, 0.4 * K, fr.at(pu, offs[i], zc)));
      // panel frame
      structure.add('frame', box(1.5 * K, ph * K, 1.2 * K, fr.at(pu - pw / 2 + 0.75, offs[i], zc)));
      structure.add('frame', box(1.5 * K, ph * K, 1.2 * K, fr.at(pu + pw / 2 - 0.75, offs[i], zc)));
      structure.add('frame', box(pw * K, 1.5 * K, 1.2 * K, fr.at(pu, offs[i], sill + FW + 0.75)));
      structure.add('frame', box(pw * K, 1.5 * K, 1.2 * K, fr.at(pu, offs[i], head - FW - 0.75)));
    });
    return;
  }

  // door
  frame(t + 0.5, false);
  const swing = o.swing ?? 'in-left';
  const side = swing.startsWith('out') ? -1 : 1; // in = toward +v (left of a→b), out = toward −v
  const isMain = tag.startsWith('MD');
  const lh = h - FW - 0.5;
  const alpha = (isMain ? 35 : 28) * (Math.PI / 180);
  const leaf = (hingeU: number, dirU: number, lw: number) => {
    const du = dirU * Math.cos(alpha);
    const dv = side * Math.sin(alpha);
    const ang = Math.atan2(dv, du);
    structure.add(isMain ? 'doorMain' : 'door', box(lw * K, lh * K, 1.6 * K, fr.at(hingeU + (lw / 2) * du, (lw / 2) * dv, sill + 0.5 + lh / 2, ang)));
    structure.add('metal', box(1 * K, 5 * K, 3.6 * K, fr.at(hingeU + (lw - 4) * du, (lw - 4) * dv, sill + 40, ang)));
  };
  const clear = w - 2 * FW;
  if ((o.leaves ?? 1) >= 2) {
    leaf(u0 + FW, 1, clear / 2);
    leaf(u1 - FW, -1, clear / 2);
  } else if (swing.endsWith('left')) leaf(u0 + FW, 1, clear);
  else leaf(u1 - FW, -1, clear);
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
  const siteWalk = new Buckets();
  const s = ground?.site;
  const pad = 30 * 12;
  site.add('grass', flatPoly([
    [box3.min.x / K - 2 * pad, (-box3.max.z) / K - 2 * pad],
    [box3.max.x / K + 2 * pad, (-box3.max.z) / K - 2 * pad],
    [box3.max.x / K + 2 * pad, (-box3.min.z) / K + 2 * pad],
    [box3.min.x / K - 2 * pad, (-box3.min.z) / K + 2 * pad],
  ], -1.5));
  siteWalk.add('walk', flatPoly([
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
    site: site.merge(),
    siteWalkable: siteWalk.merge().walk ?? null,
    roadLabels,
    bounds: { min: box3.min.clone(), max: box3.max.clone(), center },
    spawn: computeSpawn(ground, box3),
  };
}

/** Spawn ~2 m outside the ground-floor entrance that faces the west/south road.
 *  Priority: tag MD > GATE > ENTRY/ENTRANCE > door > sliding > other opening; west/south-facing first. */
function computeSpawn(ground: FloorData | undefined, box3: THREE.Box3): BuildingBuild['spawn'] {
  const fallback = () => {
    const pos = new THREE.Vector3(box3.min.x - 3, 0, box3.max.z + 3); // SW corner, outside
    const c = box3.getCenter(new THREE.Vector3());
    return { pos, yaw: Math.atan2(-(c.x - pos.x), -(c.z - pos.z)) };
  };
  if (!ground) return fallback();
  const walls = new Map((ground.walls ?? []).map((w) => [w.id, w]));
  const outline = ground.slab?.poly;
  const inside = (x: number, y: number) =>
    outline ? pointInPoly(x, y, outline)
      : x > box3.min.x / K && x < box3.max.x / K && y > -box3.max.z / K && y < -box3.min.z / K;
  const D = 80;
  type Cand = { score: number; sx: number; sy: number; px: number; py: number };
  const cands: Cand[] = [];
  for (const o of ground.openings ?? []) {
    if (!['door', 'sliding', 'opening'].includes(o.type)) continue;
    const wall = walls.get(o.wall);
    if (!wall || wall.kind === 'internal') continue;
    const tag = (o.tag ?? o.name ?? '').toUpperCase();
    if (tag.includes('LIFT')) continue;
    const L = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (L < 1) continue;
    const ux = (wall.b[0] - wall.a[0]) / L, uy = (wall.b[1] - wall.a[1]) / L;
    const px = wall.a[0] + ux * o.at, py = wall.a[1] + uy * o.at;
    let nx = -uy, ny = ux;
    const inA = inside(px + nx * D, py + ny * D), inB = inside(px - nx * D, py - ny * D);
    if (inA && inB) continue; // not on the outside
    if (inA && !inB) { nx = -nx; ny = -ny; }
    let score = tag.startsWith('MD') ? 60 : tag.includes('GATE') ? 50 : tag.includes('ENTR') ? 45
      : o.type === 'door' ? 30 : o.type === 'sliding' ? 20 : 10;
    if (nx < -0.7 || ny < -0.7) score += 100; // faces west or south road
    score += o.width / 1000;
    cands.push({ score, sx: px + nx * D, sy: py + ny * D, px, py });
  }
  const best = cands.sort((a, b) => b.score - a.score)[0];
  if (!best) return fallback();
  const pos = w3(best.sx, best.sy, 0);
  const target = w3(best.px, best.py, 0);
  // camera yaw: looking along −Z at yaw 0
  const yaw = Math.atan2(-(target.x - pos.x), -(target.z - pos.z));
  return { pos, yaw };
}
