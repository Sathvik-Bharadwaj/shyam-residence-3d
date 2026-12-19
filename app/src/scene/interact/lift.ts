// Lift runtime: a cabin that travels in the shaft, landing doors that only open when the cabin is there,
// and the walker riding on the cabin floor. Pure TypeScript (also driven by scripts/walk-test.ts).
import { makeDynBox, type Body, type DynBox } from '../walkPhysics';
import type { OpState, Operables } from './ops';
import type { LiftDef } from './parts';

export type LiftPhase = 'idle' | 'closing' | 'moving' | 'opening';
const smoother = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));

export class Lift {
  /** world height of the landing level the cabin floor is aligned with (cabin floor = y + def.sill) */
  y: number;
  /** floor index the cabin is at (or left from, while moving) */
  at = 0;
  dest = 0;
  phase: LiftPhase = 'idle';
  private from = 0;
  private to = 0;
  private t = 0;
  private dur = 1;
  readonly doors: (OpState | null)[];
  /** [floor, back, left, right, return L, return R, front (only while travelling)] */
  readonly boxes: DynBox[];
  private readonly c: number;
  private readonly s: number;

  constructor(readonly def: LiftDef, ops: Operables) {
    this.doors = def.floors.map((f) => ops.byId.get(f.doorId) ?? null);
    for (const d of this.doors) if (d) d.managed = true;
    this.y = def.floors[0].y;
    this.c = Math.cos(def.ry); this.s = Math.sin(def.ry);
    this.boxes = [];
    for (let i = 0; i < 7; i++) this.boxes.push(makeDynBox());
    this.sync();
  }

  get floorY() { return this.y + this.def.sill; }
  /** open fraction (eased input) of the doors at the cabin's floor; 0 while travelling */
  get doorOpen() { return this.phase === 'moving' ? 0 : (this.doors[this.at]?.open ?? 0); }

  private local(x: number, z: number, out: { x: number; z: number }) {
    const rx = x - this.def.x, rz = z - this.def.z;
    out.x = rx * this.c - rz * this.s; out.z = rx * this.s + rz * this.c;
  }
  private readonly tmp = { x: 0, z: 0 };

  /** is the walker standing in the cabin? */
  contains(b: Body): boolean {
    this.local(b.x, b.z, this.tmp);
    return Math.abs(this.tmp.x) <= this.def.inner.hw && Math.abs(this.tmp.z) <= this.def.inner.hd + 0.05 &&
      b.feet > this.floorY - 0.35 && b.feet < this.floorY + 0.6;
  }
  /** is the walker in the doorway or the cabin (so the doors must not close)? */
  private inDoorway(b: Body): boolean {
    this.local(b.x, b.z, this.tmp);
    const d = this.def;
    return Math.abs(this.tmp.x) < d.inner.hw && this.tmp.z > d.inner.hd - 0.12 && this.tmp.z < d.halfD + 0.75 &&
      Math.abs(b.feet - this.y) < 0.6;
  }

  private sync() {
    const d = this.def, fy = this.floorY;
    const put = (b: DynBox, lx: number, lz: number, hx: number, hz: number, y0: number, y1: number, on: boolean, ground: boolean) => {
      b.cx = d.x + lx * this.c + lz * this.s; b.cz = d.z - lx * this.s + lz * this.c;
      b.hx = hx; b.hz = hz; b.c = this.c; b.s = this.s; b.y0 = y0; b.y1 = y1; b.on = on; b.ground = ground;
    };
    // the floor covers the whole shaft (and the door threshold) so there is never a gap to fall through
    put(this.boxes[0], 0, 0.06, d.halfW + 0.06, d.halfD + 0.14, fy - 0.12, fy, true, true);
    for (let i = 0; i < d.walls.length && i < 5; i++) {
      const w = d.walls[i];
      put(this.boxes[i + 1], w.cx, w.cz, w.hx, w.hz, this.y + w.cy - w.hy, this.y + w.cy + w.hy, true, false);
    }
    put(this.boxes[6], 0, d.inner.hd + 0.05, d.inner.hw, 0.05, fy, fy + d.inner.h, this.phase === 'moving', false);
  }

  /** Call the lift to a floor / send it there. At the cabin's own floor this opens or closes the doors. */
  request(k: number): boolean {
    if (k < 0 || k >= this.def.floors.length) return false;
    if (this.phase === 'moving') return false;
    const door = this.doors[this.at];
    if (k === this.at) {
      if (door) { door.target = door.target > 0.5 ? 0 : 1; this.phase = door.target > 0.5 ? 'opening' : 'idle'; }
      return true;
    }
    this.dest = k;
    if (door && door.open > 0) { door.target = 0; this.phase = 'closing'; }
    else this.depart();
    return true;
  }
  /** Open the doors at the cabin's floor (no-op while travelling). */
  openDoors() {
    if (this.phase === 'moving') return;
    const door = this.doors[this.at];
    if (door) { door.target = 1; this.phase = 'opening'; this.dest = this.at; }
  }

  private depart() {
    this.from = this.y; this.to = this.def.floors[this.dest].y;
    this.t = 0; this.dur = 2.0 + Math.abs(this.to - this.from) / 1.25;
    this.phase = 'moving';
  }

  update(dt: number, body: Body | null) {
    const door = this.doors[this.at];
    if (this.phase === 'closing') {
      if (door && body && this.inDoorway(body) && !this.contains(body)) door.target = 1; // someone in the doorway: reopen
      else if (door) door.target = 0;
      if (!door || door.open === 0) this.depart();
    } else if (this.phase === 'moving') {
      const riding = !!body && this.contains(body);
      this.t += dt;
      const f = Math.min(1, this.t / this.dur);
      this.y = this.from + (this.to - this.from) * smoother(f);
      if (riding && body) { body.feet = this.floorY; body.vy = 0; body.grounded = true; }
      if (f >= 1) {
        this.y = this.to; this.at = this.dest; this.phase = 'opening';
        const d2 = this.doors[this.at];
        if (d2) d2.target = 1;
      }
    } else if (this.phase === 'opening') {
      if (!door || door.open === door.target) this.phase = 'idle';
    }
    this.sync();
  }

  /** test / screenshot helper: put the cabin at a floor instantly */
  jump(k: number, open = false) {
    for (const d of this.doors) d?.set(0);
    this.at = this.dest = k; this.y = this.def.floors[k].y; this.phase = 'idle';
    if (open) this.doors[k]?.set(1);
    this.sync();
  }
}
