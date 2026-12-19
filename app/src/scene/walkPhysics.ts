// Pure first-person physics (no React, no DOM) — used by WalkControls and by scripts/walk-test.ts.
//
// The walker is an upright capsule (radius RADIUS, from feet + STEP_UP to feet + BODY) that is pushed out of
//   · static triangle meshes ("layers", each with a three-mesh-bvh BVH: house, furniture, facade, surroundings), and
//   · dynamic boxes (door leaves, shutters, gates, the lift cabin) whose pose changes every frame.
// Horizontal motion is sub-stepped so nothing tunnels at low frame rates; the ground is found with a vertical
// query against the same solids (plus invisible stair ramps), with step-up, stick-to-ground and gravity.
// Invariant: a body that starts free never ends a step inside a solid — a move that cannot be resolved is undone.
import * as THREE from 'three';
import { MeshBVH, type ExtendedTriangle } from 'three-mesh-bvh';

export const EYE = 1.62;      // eye height above the feet (m)
export const RADIUS = 0.22;   // body radius (m)
export const BODY = 1.76;     // body height (m)
export const STEP_UP = 0.3;   // highest rise that is simply walked up (stair risers here are 0.145–0.16 m)
export const FOOT = 0.11;      // half a foot length: gaps narrower than 2 × FOOT are bridged
export const STEP_DOWN = 0.32; // largest drop that is followed without "falling" (keeps contact going down stairs)
export const WALK = 1.45;     // m/s
export const RUN = 3.4;       // m/s
export const WORLD_RADIUS = 290; // walkable disc around the house (m)
const G = 9.81;
const MAX_SUB = 0.07;         // longest horizontal sub-step (m) — well below RADIUS and the thinnest wall
const TOL = 1.5e-3;           // accepted residual penetration (m)

export interface Body { x: number; z: number; feet: number; vy: number; grounded: boolean }
export const makeBody = (x = 0, z = 0, feet = 0): Body => ({ x, z, feet, vy: 0, grounded: true });

/** Dynamic collider: a box rotated about the vertical axis. (c, s) = cos/sin of its rotation about +Y. */
export interface DynBox {
  cx: number; cz: number; hx: number; hz: number; c: number; s: number;
  y0: number; y1: number;
  /** collides with the walker */ on: boolean;
  /** its top face can be stood on (lift floor) */ ground: boolean;
}
export const makeDynBox = (): DynBox => ({ cx: 0, cz: 0, hx: 0, hz: 0, c: 1, s: 0, y0: 0, y1: 0, on: false, ground: false });

interface Layer { name: string; src: THREE.BufferGeometry | null; bvh: MeshBVH | null; solid: boolean; ground: boolean; on: boolean }

export interface World {
  /** Install / replace a static collision mesh (world metres). `solid`: blocks the capsule; `ground`: can be stood on. */
  setLayer(name: string, g: THREE.BufferGeometry | null, opts?: { solid?: boolean; ground?: boolean }): void;
  layerSource(name: string): THREE.BufferGeometry | null;
  enableLayer(name: string, on: boolean): void;
  /** Dynamic boxes (mutated in place by their owners). */
  dyn: DynBox[];
  /** Height of the open ground outside the house. */
  groundPlane: number;
  /** Advance by a horizontal displacement (m) with gravity. Returns false if the body left the world (respawn). */
  step(b: Body, dx: number, dz: number, dt: number): boolean;
  /** Highest surface under (x, z) that is not higher than `top`. */
  groundAt(x: number, z: number, top: number): number;
  /** Deepest penetration (m) of the capsule standing at (x, z, feet); 0 = free. */
  penetration(x: number, z: number, feet: number): number;
  /** Put the body on the ground at the nearest free spot around (x, z). */
  place(b: Body, x: number, z: number, feet: number): boolean;
  /** Distance to the first static solid along a ray, or Infinity. */
  raycast(o: THREE.Vector3, d: THREE.Vector3, far: number): number;
  stats: { triangles: number };
}

export function makeWorld(): World {
  const layers: Layer[] = [];
  const dyn: DynBox[] = [];
  const stats = { triangles: 0 };

  const setLayer: World['setLayer'] = (name, g, opts) => {
    let l = layers.find((x) => x.name === name);
    if (!l) { l = { name, src: null, bvh: null, solid: true, ground: true, on: true }; layers.push(l); }
    if (opts?.solid !== undefined) l.solid = opts.solid;
    if (opts?.ground !== undefined) l.ground = opts.ground;
    l.src = g;
    l.bvh = null;
    const pos = g?.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (g && pos && pos.count >= 3) {
      // private copy: MeshBVH adds an index to the geometry it is given
      const own = new THREE.BufferGeometry();
      own.setAttribute('position', pos);
      if (g.index) own.setIndex(g.index.clone());
      l.bvh = new MeshBVH(own, { maxLeafTris: 8 });
    }
    stats.triangles = 0;
    for (const x of layers) if (x.bvh) stats.triangles += (x.bvh.geometry.index?.count ?? 0) / 3;
  };

  // ------------------------------------------------------------ ground query (vertical line, no allocations)
  const gq = { x: 0, z: 0, top: 0, best: 0 };
  const groundCb = {
    intersectsBounds: (b: THREE.Box3) =>
      gq.x >= b.min.x && gq.x <= b.max.x && gq.z >= b.min.z && gq.z <= b.max.z && b.min.y <= gq.top && b.max.y > gq.best,
    intersectsTriangle: (t: ExtendedTriangle) => {
      const ax = t.a.x, az = t.a.z, bx = t.b.x, bz = t.b.z, cx = t.c.x, cz = t.c.z;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (d > -1e-9 && d < 1e-9) return false; // vertical face
      const u = ((bz - cz) * (gq.x - cx) + (cx - bx) * (gq.z - cz)) / d;
      const v = ((cz - az) * (gq.x - cx) + (ax - cx) * (gq.z - cz)) / d;
      const w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) return false;
      const y = u * t.a.y + v * t.b.y + w * t.c.y;
      if (y <= gq.top && y > gq.best) gq.best = y;
      return false;
    },
  };
  const world = { groundPlane: 0 };

  const groundAt = (x: number, z: number, top: number): number => {
    gq.x = x; gq.z = z; gq.top = top;
    gq.best = world.groundPlane <= top ? world.groundPlane : -1e9;
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (l.on && l.ground && l.bvh) l.bvh.shapecast(groundCb);
    }
    for (let i = 0; i < dyn.length; i++) {
      const d = dyn[i];
      if (!d.ground || !d.on || d.y1 > top || d.y1 <= gq.best) continue;
      const rx = x - d.cx, rz = z - d.cz;
      const lx = rx * d.c - rz * d.s, lz = rx * d.s + rz * d.c;
      if (lx >= -d.hx && lx <= d.hx && lz >= -d.hz && lz <= d.hz) gq.best = d.y1;
    }
    return gq.best;
  };

  // ------------------------------------------------------------ capsule vs solids
  const seg = new THREE.Line3();
  const triPt = new THREE.Vector3(), capPt = new THREE.Vector3();
  const cq = { x: 0, z: 0, y0: 0, y1: 0, pen: 0, push: false, stuck: false };
  const RB = RADIUS + 0.08;
  const capCb = {
    intersectsBounds: (b: THREE.Box3) =>
      b.min.x <= cq.x + RB && b.max.x >= cq.x - RB && b.min.z <= cq.z + RB && b.max.z >= cq.z - RB &&
      b.min.y <= cq.y1 + RADIUS && b.max.y >= cq.y0 - RADIUS,
    intersectsTriangle: (t: ExtendedTriangle) => {
      seg.start.set(cq.x, cq.y0, cq.z);
      seg.end.set(cq.x, cq.y1, cq.z);
      const d = t.closestPointToSegment(seg, triPt, capPt);
      if (d >= RADIUS) return false;
      if (RADIUS - d > cq.pen) cq.pen = RADIUS - d;
      if (!cq.push) return false;
      const hx = capPt.x - triPt.x, hz = capPt.z - triPt.z, v = capPt.y - triPt.y;
      const e = Math.sqrt(hx * hx + hz * hz);
      if (e < 1e-6) { cq.stuck = true; return false; } // the axis itself touches the surface: cannot be solved sideways
      // slide out horizontally until the contact point is exactly RADIUS away (v = height difference, kept)
      const want = Math.sqrt(Math.max(RADIUS * RADIUS - v * v, 0));
      const p = want - e + 2e-4;
      if (p > 0) { cq.x += (hx / e) * p; cq.z += (hz / e) * p; }
      return false;
    },
  };

  /** One pass over everything solid. With push = true the capsule is moved out as contacts are found. */
  const pass = (feet: number, push: boolean): number => {
    cq.y0 = feet + STEP_UP + RADIUS; cq.y1 = feet + BODY - RADIUS; cq.pen = 0; cq.push = push;
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (l.on && l.solid && l.bvh) l.bvh.shapecast(capCb);
    }
    const lo = feet + STEP_UP, hi = feet + BODY;
    for (let i = 0; i < dyn.length; i++) {
      const d = dyn[i];
      if (!d.on || d.y1 <= lo || d.y0 >= hi) continue;
      const rx = cq.x - d.cx, rz = cq.z - d.cz;
      const lx = rx * d.c - rz * d.s, lz = rx * d.s + rz * d.c;
      const qx = lx < -d.hx ? -d.hx : lx > d.hx ? d.hx : lx;
      const qz = lz < -d.hz ? -d.hz : lz > d.hz ? d.hz : lz;
      let nx = lx - qx, nz = lz - qz;
      const dist = Math.sqrt(nx * nx + nz * nz);
      let depth: number;
      if (dist > 1e-7) {
        if (dist >= RADIUS) continue;
        depth = RADIUS - dist; nx /= dist; nz /= dist;
      } else {
        // centre inside the box: leave through the nearest face
        const px = d.hx - Math.abs(lx), pz = d.hz - Math.abs(lz);
        if (px < pz) { nx = lx >= 0 ? 1 : -1; nz = 0; depth = px + RADIUS; }
        else { nx = 0; nz = lz >= 0 ? 1 : -1; depth = pz + RADIUS; }
      }
      if (depth > cq.pen) cq.pen = depth;
      if (push) {
        const p = depth + 2e-4;
        // local → world (rotation by +angle)
        cq.x += (nx * d.c + nz * d.s) * p;
        cq.z += (-nx * d.s + nz * d.c) * p;
      }
    }
    return cq.pen;
  };

  /** Push the capsule at (cq.x, cq.z) out of everything. Returns the residual penetration (≤ TOL when free). */
  const resolve = (feet: number): number => {
    cq.stuck = false;
    for (let it = 0; it < 7; it++) {
      const pen = pass(feet, true);
      if (cq.stuck) return RADIUS;
      if (pen <= TOL) return pen;
    }
    const pen = pass(feet, false);
    return cq.stuck ? RADIUS : pen;
  };

  const penetration = (x: number, z: number, feet: number): number => {
    cq.x = x; cq.z = z;
    return pass(feet, false);
  };

  /** Try to stand at (x, z) with the given feet height; on success writes the resolved position into the body. */
  const tryMove = (b: Body, x: number, z: number, limit: number): boolean => {
    cq.x = x; cq.z = z;
    if (resolve(b.feet) > limit) return false;
    let nx = cq.x, nz = cq.z;
    const g = groundAt(nx, nz, b.feet + STEP_UP);
    if (g > b.feet + 1e-4) {
      // stepping up: the raised body must fit as well (head-room under slabs / flights, taller obstacles)
      cq.x = nx; cq.z = nz;
      if (resolve(g) > limit) return false;
      nx = cq.x; nz = cq.z;
      const g2 = groundAt(nx, nz, g + 1e-3);
      if (g2 < g - STEP_DOWN) return false; // pushed off the surface we wanted to step onto
      b.feet = g2; b.vy = 0; b.grounded = true;
    }
    b.x = nx; b.z = nz;
    return true;
  };

  const settle = (b: Body, dt: number) => {
    const top = b.feet + STEP_UP;
    const g = groundAt(b.x, b.z, top);
    if (g >= b.feet - 1e-4) { b.feet = Math.max(b.feet, g); b.vy = 0; b.grounded = true; return; }
    if (b.grounded && b.feet - g <= STEP_DOWN) { b.feet = g; b.vy = 0; return; }
    if (b.grounded) {
      // nothing under the centre: a foot still bridges narrow gaps (construction joints, the slot between a
      // stair and the slab edge) and holds on an edge until the body is clearly past it
      let gm = groundAt(b.x + FOOT, b.z, top);
      let h = groundAt(b.x - FOOT, b.z, top); if (h > gm) gm = h;
      h = groundAt(b.x, b.z + FOOT, top); if (h > gm) gm = h;
      h = groundAt(b.x, b.z - FOOT, top); if (h > gm) gm = h;
      if (b.feet - gm <= STEP_DOWN) { if (gm < b.feet) b.feet = gm; b.vy = 0; return; }
    }
    // falling
    b.grounded = false;
    b.vy -= G * dt;
    if (b.vy < -30) b.vy = -30;
    const nf = b.feet + b.vy * dt;
    if (nf <= g) { b.feet = g; b.vy = 0; b.grounded = true; } else b.feet = nf;
  };

  const place: World['place'] = (b, x, z, feet) => {
    for (let ring = 0; ring <= 30; ring++) {
      const r = ring * 0.1;
      const n = ring === 0 ? 1 : 16;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + ring * 0.37;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const g = groundAt(px, pz, feet + STEP_UP);
        if (g < feet - 1.5) continue;
        if (penetration(px, pz, g) <= TOL) {
          b.x = px; b.z = pz; b.feet = g; b.vy = 0; b.grounded = true;
          return true;
        }
      }
    }
    b.x = x; b.z = z; b.feet = feet; b.vy = 0;
    return false;
  };

  const step: World['step'] = (b, dx, dz, dt) => {
    const dist = Math.sqrt(dx * dx + dz * dz);
    const n = dist > 1e-9 ? Math.max(1, Math.ceil(dist / MAX_SUB)) : 1;
    const sx = dx / n, sz = dz / n, sdt = dt / n;
    // a body that is already inside something (teleport, a layer that appeared, a door that was forced) is put
    // at the nearest free spot first — it is never allowed to ghost through solids.
    const startPen = penetration(b.x, b.z, b.feet);
    let limit = TOL;
    if (startPen > TOL) {
      if (!place(b, b.x, b.z, b.feet)) limit = startPen + 1e-3;
    }
    for (let i = 0; i < n; i++) {
      if (dist > 1e-9) {
        if (!tryMove(b, b.x + sx, b.z + sz, limit)) {
          // blocked diagonally (e.g. squeezed into a corner): try each axis on its own, else stay
          if (!(sx !== 0 && tryMove(b, b.x + sx, b.z, limit))) {
            if (sz !== 0) tryMove(b, b.x, b.z + sz, limit);
          }
        }
      } else if (startPen <= TOL && dyn.length) {
        // standing still: a moving door may have come to rest against us — make room without changing floors
        cq.x = b.x; cq.z = b.z;
        if (pass(b.feet, false) > TOL) tryMove(b, b.x, b.z, limit);
      }
      settle(b, sdt);
    }
    const r2 = b.x * b.x + b.z * b.z;
    if (r2 > WORLD_RADIUS * WORLD_RADIUS) { const k = WORLD_RADIUS / Math.sqrt(r2); b.x *= k; b.z *= k; }
    return b.feet > -40;
  };

  const ray = new THREE.Ray();
  const raycast: World['raycast'] = (o, d, far) => {
    ray.origin.copy(o); ray.direction.copy(d);
    let best = Infinity;
    for (const l of layers) {
      if (!l.on || !l.solid || !l.bvh) continue;
      const hit = l.bvh.raycastFirst(ray, THREE.DoubleSide, 0, far);
      if (hit && hit.distance < best) best = hit.distance;
    }
    return best;
  };

  return {
    setLayer,
    layerSource: (name) => layers.find((l) => l.name === name)?.src ?? null,
    enableLayer: (name, on) => { const l = layers.find((x) => x.name === name); if (l) l.on = on; },
    dyn,
    get groundPlane() { return world.groundPlane; },
    set groundPlane(v: number) { world.groundPlane = v; },
    step, groundAt, penetration, place, raycast, stats,
  };
}
