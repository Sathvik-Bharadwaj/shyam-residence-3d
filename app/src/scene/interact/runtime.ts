// The walk simulation: physics world + operable parts + lift, wired together. Pure TypeScript (no React / DOM),
// so the same object is driven by the app (src/scene/interact/sim.ts) and by scripts/walk-test.ts.
import type * as THREE from 'three';
import type { BuildingBuild } from '../../geometry/build';
import { makeWorld, type Body, type World } from '../walkPhysics';
import { mergePositions } from './geom';
import { Lift } from './lift';
import { Operables, type OpState } from './ops';

export interface SimOptions {
  /** solids of the surroundings (may be null / change later — polled by refresh()) */
  context?: () => THREE.BufferGeometry | null;
  /** height of the open ground around the house */
  groundY?: number;
}

export interface Sim {
  world: World;
  ops: Operables;
  lift: Lift | null;
  /** advance doors / shutters / gates / lift; `body` = the walker (or null in orbit mode) */
  update(dt: number, body: Body | null): void;
  /** E on an operable: toggle it, or call / operate the lift */
  use(op: OpState, body: Body | null): void;
  /** re-read the collision hooks filled by other modules (cheap when nothing changed) */
  refresh(): void;
  setFurniture(on: boolean): void;
  setContext(on: boolean): void;
}

export function createSim(b: BuildingBuild, opts: SimOptions = {}): Sim {
  const world = makeWorld();
  world.groundPlane = opts.groundY ?? 0;
  world.setLayer('house', b.collision);
  world.setLayer('ramps', b.ramps, { solid: false, ground: true });
  const ops = new Operables(b.operables);
  const lift = b.lift ? new Lift(b.lift, ops) : null;
  for (const d of ops.allBoxes()) world.dyn.push(d);
  if (lift) for (const d of lift.boxes) world.dyn.push(d);

  let furnKey: (THREE.BufferGeometry | null)[] = [];
  const refresh = () => {
    const furn = b.floors.map((f) => f.furnitureCollision);
    if (furn.length !== furnKey.length || furn.some((g, i) => g !== furnKey[i])) {
      furnKey = furn;
      world.setLayer('furniture', mergePositions(furn));
    }
    const fac = b.facade?.collision ?? null;
    if (world.layerSource('facade') !== fac) world.setLayer('facade', fac);
    if (opts.context) {
      let c: THREE.BufferGeometry | null = null;
      try { c = opts.context(); } catch { c = null; }
      if (world.layerSource('context') !== c) world.setLayer('context', c);
    }
  };
  refresh();

  return {
    world, ops, lift, refresh,
    update(dt, body) {
      lift?.update(dt, body);
      ops.update(dt, body);
    },
    use(op, body) {
      if (op.def.kind === 'lift' && lift) {
        const k = lift.def.floors.findIndex((f) => f.doorId === op.def.id);
        if (k >= 0) lift.request(k);
        return;
      }
      ops.toggle(op, body);
    },
    setFurniture: (on) => world.enableLayer('furniture', on),
    setContext: (on) => world.enableLayer('context', on),
  };
}
