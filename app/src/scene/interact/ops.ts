// Operable building parts (swing doors, sliding doors, lift landing doors, rolling shutters, gates):
// definitions produced by the geometry build + their runtime state. Pure TypeScript (runs under node for the tests).
import type * as THREE from 'three';
import { BODY, makeDynBox, RADIUS, type Body, type DynBox } from '../walkPhysics';

export interface PartPose { x: number; y: number; z: number; ry: number; visible: boolean }
/** Collider of a part in its own local frame (metres). */
export interface LocalBox { cx: number; cy: number; cz: number; hx: number; hy: number; hz: number }

export interface OpPart {
  /** render geometry per material key, in the part's LOCAL frame (metres) */
  geoms: Record<string, THREE.BufferGeometry>;
  box: LocalBox | null;
  /** world pose of the local frame for an eased open fraction t (0 closed … 1 open); dir = ±1 swing direction */
  pose(t: number, dir: number, out: PartPose): void;
}

export type OpKind = 'door' | 'sliding' | 'lift' | 'shutter' | 'gate';

export interface OperableDef {
  id: string;
  floorId: string;
  kind: OpKind;
  /** e.g. "main door", "door", "sliding door", "lift", "shutter", "gate" — used in the prompt */
  label: string;
  parts: OpPart[];
  /** extra look-at targets that do not move (shutter guides, lift call button …) */
  zones: DynBox[];
  /** seconds for a full open / close */
  duration: number;
  /** hinged leaves: the wall plane, to decide which way to swing. n points to the natural swing side. */
  flip: { px: number; pz: number; nx: number; nz: number; reach: number; half: number } | null;
  /** lift landing door: index of the floor it serves */
  liftFloor?: number;
  /** world point used for distance checks / the minimap */
  centre: [number, number, number];
}

export const smoother = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));

function setBox(out: DynBox, pose: PartPose, b: LocalBox | null) {
  if (!b || !pose.visible) { out.on = false; return; }
  const c = Math.cos(pose.ry), s = Math.sin(pose.ry);
  out.cx = pose.x + b.cx * c + b.cz * s;
  out.cz = pose.z - b.cx * s + b.cz * c;
  out.hx = b.hx; out.hz = b.hz; out.c = c; out.s = s;
  out.y0 = pose.y + b.cy - b.hy; out.y1 = pose.y + b.cy + b.hy;
  out.on = true;
}

/** circle (body) vs rotated box, with vertical overlap */
export function boxHitsBody(d: DynBox, b: Body, margin: number): boolean {
  if (!d.on || d.y1 <= b.feet + 0.05 || d.y0 >= b.feet + BODY) return false;
  const rx = b.x - d.cx, rz = b.z - d.cz;
  const lx = rx * d.c - rz * d.s, lz = rx * d.s + rz * d.c;
  const qx = Math.max(-d.hx, Math.min(d.hx, lx)), qz = Math.max(-d.hz, Math.min(d.hz, lz));
  const r = RADIUS + margin;
  return (lx - qx) * (lx - qx) + (lz - qz) * (lz - qz) < r * r;
}

/** horizontal clearance between the body and a rotated box (Infinity when they do not overlap vertically) */
export function boxGap(d: DynBox, b: Body): number {
  if (!d.on || d.y1 <= b.feet + 0.05 || d.y0 >= b.feet + BODY) return Infinity;
  const rx = b.x - d.cx, rz = b.z - d.cz;
  const lx = rx * d.c - rz * d.s, lz = rx * d.s + rz * d.c;
  const ox = Math.abs(lx) - d.hx, oz = Math.abs(lz) - d.hz;
  if (ox <= 0 && oz <= 0) return Math.max(ox, oz) - RADIUS; // centre inside the box
  return Math.hypot(Math.max(ox, 0), Math.max(oz, 0)) - RADIUS;
}

/** distance along a ray to a rotated box grown by `m`, or Infinity */
export function rayBox(d: DynBox, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, m: number): number {
  const rx = ox - d.cx, rz = oz - d.cz;
  const lox = rx * d.c - rz * d.s, loz = rx * d.s + rz * d.c;
  const ldx = dx * d.c - dz * d.s, ldz = dx * d.s + dz * d.c;
  let t0 = 0, t1 = Infinity;
  const slab = (o: number, dir: number, lo: number, hi: number) => {
    if (Math.abs(dir) < 1e-9) return o >= lo && o <= hi;
    let a = (lo - o) / dir, b = (hi - o) / dir;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    return t0 <= t1;
  };
  if (!slab(lox, ldx, -d.hx - m, d.hx + m)) return Infinity;
  if (!slab(oy, dy, d.y0 - m, d.y1 + m)) return Infinity;
  if (!slab(loz, ldz, -d.hz - m, d.hz + m)) return Infinity;
  return t0;
}

export class OpState {
  /** linear open fraction 0…1 */
  open = 0;
  target = 0;
  dir = 1;
  /** true while a leaf is waiting for the walker to get out of its way */
  blocked = false;
  /** controlled by the lift (not directly togglable) */
  managed = false;
  readonly poses: PartPose[];
  readonly boxes: DynBox[];
  private readonly scratchPose: PartPose = { x: 0, y: 0, z: 0, ry: 0, visible: true };
  private readonly scratchBox: DynBox = makeDynBox();

  constructor(readonly def: OperableDef) {
    this.poses = def.parts.map(() => ({ x: 0, y: 0, z: 0, ry: 0, visible: true }));
    this.boxes = def.parts.map(() => makeDynBox());
    this.apply();
  }
  get moving() { return this.open !== this.target; }
  get isOpen() { return this.target > 0.5; }

  apply() {
    const e = smoother(this.open);
    for (let i = 0; i < this.def.parts.length; i++) {
      this.def.parts[i].pose(e, this.dir, this.poses[i]);
      setBox(this.boxes[i], this.poses[i], this.def.parts[i].box);
    }
  }
  /** clearance (m) between the body and the nearest part at linear fraction f; negative = overlapping */
  private gapAt(f: number, body: Body): number {
    const e = smoother(f);
    let gap = Infinity;
    for (const p of this.def.parts) {
      if (!p.box) continue;
      p.pose(e, this.dir, this.scratchPose);
      setBox(this.scratchBox, this.scratchPose, p.box);
      const g = boxGap(this.scratchBox, body);
      if (g < gap) gap = g;
    }
    return gap;
  }
  set(open: number) { this.open = this.target = open; this.blocked = false; this.apply(); }

  update(dt: number, body: Body | null) {
    if (this.open === this.target) { this.blocked = false; return; }
    const stepF = dt / this.def.duration;
    const next = this.target > this.open ? Math.min(this.target, this.open + stepF) : Math.max(this.target, this.open - stepF);
    if (body) {
      // never push or trap the walker: a part may not move INTO them — it waits. (Someone leaning on a door that
      // swings / slides / rolls away from them does not hold it up.)
      const g1 = this.gapAt(next, body);
      if (g1 < 0.03 && g1 < this.gapAt(this.open, body) - 1e-4) { this.blocked = true; return; }
    }
    this.blocked = false;
    this.open = next;
    this.apply();
  }
}

export class Operables {
  readonly list: OpState[];
  readonly byId = new Map<string, OpState>();
  constructor(defs: OperableDef[]) {
    this.list = defs.map((d) => new OpState(d));
    for (const s of this.list) this.byId.set(s.def.id, s);
  }
  /** every dynamic collider, for the physics world */
  allBoxes(): DynBox[] { return this.list.flatMap((s) => s.boxes); }

  update(dt: number, body: Body | null) {
    for (let i = 0; i < this.list.length; i++) this.list[i].update(dt, body);
  }

  /** Open / close. Hinged leaves swing away from a walker who stands in their natural arc. */
  toggle(s: OpState, body: Body | null) {
    if (s.managed) return;
    const opening = s.target < 0.5;
    if (opening && s.open === 0) {
      s.dir = 1;
      const f = s.def.flip;
      if (f && body) {
        const rx = body.x - f.px, rz = body.z - f.pz;
        const side = rx * f.nx + rz * f.nz;                 // > 0: on the side the leaf swings into
        const along = Math.abs(rx * -f.nz + rz * f.nx);
        if (side > 0 && side < f.reach + RADIUS + 0.15 && along < f.half + RADIUS + 0.3) s.dir = -1;
      }
    }
    s.target = opening ? 1 : 0;
  }

  /** Nearest operable hit by a ray (part colliders + fixed zones), within maxDist. */
  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number, grow = 0.06): { op: OpState; dist: number } | null {
    let best: OpState | null = null, bd = maxDist;
    for (const s of this.list) {
      const c = s.def.centre;
      const ddx = c[0] - ox, ddz = c[2] - oz;
      if (ddx * ddx + ddz * ddz > (maxDist + 4) * (maxDist + 4)) continue;
      for (const b of s.boxes) {
        if (!b.on) continue;
        const t = rayBox(b, ox, oy, oz, dx, dy, dz, grow);
        if (t < bd) { bd = t; best = s; }
      }
      for (const z of s.def.zones) {
        const t = rayBox(z, ox, oy, oz, dx, dy, dz, grow);
        if (t < bd) { bd = t; best = s; }
      }
    }
    return best ? { op: best, dist: bd } : null;
  }
}
