// Headless walk-mode test: from the spawn point, follow each storey's stair tread centroids and
// report the height reached. Usage: npx tsx scripts/walk-test.ts [--fixture]
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildBuilding } from '../src/geometry/build';
import { fixtureFloors } from '../src/fixtures';
import { makeWorld, WALK, type Body } from '../src/scene/walkPhysics';
import type { FloorData, Poly } from '../src/types';
import { K, polyLabelPoint } from '../src/units';

const dataDir = fileURLToPath(new URL('../../data/', import.meta.url));
const floors: FloorData[] = process.argv.includes('--fixture')
  ? fixtureFloors
  : ['ground', 'first', 'second', 'terrace'].filter((id) => existsSync(dataDir + id + '.json'))
      .map((id) => JSON.parse(readFileSync(dataDir + id + '.json', 'utf8')));
floors.sort((a, b) => a.elevation - b.elevation);
const b = buildBuilding(floors);
const w = makeWorld(b);
const dt = 1 / 60;

function goTo(s: Body, tx: number, tz: number, maxT = 20) {
  for (let t = 0; t < maxT; t += dt) {
    const dx = tx - s.x, dz = tz - s.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) return true;
    const v = Math.min(WALK * dt, d);
    w.step(s, (dx / d) * v, (dz / d) * v, dt);
  }
  return false;
}
const c = (p: Poly) => { const [x, y] = polyLabelPoint(p); return [x * K, -y * K] as const; };

const s: Body = { x: b.spawn.pos.x, z: b.spawn.pos.z, feet: 0, vy: 0 };
for (let i = 0; i < 30; i++) w.step(s, 0, 0, dt);
console.log(`spawn (${s.x.toFixed(2)}, ${s.z.toFixed(2)}) feet ${s.feet.toFixed(3)}`);

// teleport to each stair's first tread approach, then climb
for (const f of floors) {
  for (const st of f.stairs ?? []) {
    const steps = st.steps;
    if (!steps.length) continue;
    const [x0, z0] = c(steps[0].poly);
    const [x1, z1] = c(steps[1]?.poly ?? steps[0].poly);
    // start 0.6 m before the first tread, opposite to the direction of travel
    const dl = Math.hypot(x1 - x0, z1 - z0) || 1;
    Object.assign(s, { x: x0 - ((x1 - x0) / dl) * 0.6, z: z0 - ((z1 - z0) / dl) * 0.6, feet: f.elevation * K + 0.01, vy: 0 });
    for (let i = 0; i < 30; i++) w.step(s, 0, 0, dt);
    const startFeet = s.feet;
    let stuckAt = -1;
    for (let i = 0; i < steps.length; i++) {
      const [tx, tz] = c(steps[i].poly);
      if (!goTo(s, tx, tz, 6)) { stuckAt = i; break; }
    }
    const lastTop = (f.elevation + steps[steps.length - 1].top) * K;
    console.log(`[${f.id}] stair ${st.id}: start feet ${startFeet.toFixed(3)} → ${s.feet.toFixed(3)} m (last tread top ${lastTop.toFixed(3)} m)` +
      (stuckAt >= 0 ? `  STUCK before tread ${stuckAt}` : '  OK'));
  }
}
