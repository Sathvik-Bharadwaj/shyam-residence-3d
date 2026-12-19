// Pure first-person physics (no React) — used by WalkControls and by scripts/walk-test.ts.
import * as THREE from 'three';
import type { BuildingBuild } from '../geometry/build';

export const EYE = 1.6;
export const RADIUS = 0.22;
export const STEP_UP = 0.4; // m: max climbable rise (stair risers ≈ 0.15–0.18 m)
export const BODY = 1.75;
export const WALK = 1.5;
export const RUN = 3.6;
const G = 9.81;

export interface Body { x: number; z: number; feet: number; vy: number }

export function makeWorld(b: BuildingBuild) {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
  const meshes: THREE.Mesh[] = [];
  for (const f of b.floors) if (f.walkable) meshes.push(new THREE.Mesh(f.walkable, mat));
  if (b.siteWalkable) meshes.push(new THREE.Mesh(b.siteWalkable, mat));
  meshes.forEach((m) => m.updateMatrixWorld(true));
  const colliders = b.floors.flatMap((f) => f.colliders);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();

  const blocked = (x: number, z: number, f: number) => {
    const lo = f + STEP_UP, hi = f + BODY;
    for (const c of colliders) {
      if (c.max[1] <= lo || c.min[1] >= hi) continue;
      const cx = Math.max(c.min[0], Math.min(x, c.max[0]));
      const cz = Math.max(c.min[2], Math.min(z, c.max[2]));
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < RADIUS * RADIUS) return true;
    }
    return false;
  };

  const groundAt = (x: number, z: number, f: number): number | null => {
    ray.set(origin.set(x, f + STEP_UP, z), down);
    ray.far = 200;
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? hit.point.y : null;
  };

  /** Advance the body by a horizontal displacement (dx, dz) in metres, with gravity. Returns false if it fell out. */
  const step = (s: Body, dx: number, dz: number, dt: number): boolean => {
    const was = blocked(s.x, s.z, s.feet);
    if (dx && (was || !blocked(s.x + dx, s.z, s.feet))) s.x += dx;
    if (dz && (was || !blocked(s.x, s.z + dz, s.feet))) s.z += dz;
    const g = groundAt(s.x, s.z, s.feet);
    if (g === null) { s.vy -= G * dt; s.feet += s.vy * dt; }
    else if (g >= s.feet - 0.02) { s.feet = g; s.vy = 0; }
    else {
      s.vy -= G * dt;
      s.feet = Math.max(g, s.feet + s.vy * dt);
      if (s.feet === g) s.vy = 0;
    }
    return s.feet > -20;
  };

  return { step, blocked, groundAt };
}
