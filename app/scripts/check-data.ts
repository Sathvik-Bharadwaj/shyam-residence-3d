// Node check: lint the data + run the full geometry generator headlessly.
//   npm run check            → real ../data/*.json (whatever exists)
//   npm run check:fixture    → built-in fixture
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildBuilding } from '../src/geometry/build';
import { fixtureFloors } from '../src/fixtures';
import { lintFloors } from '../src/validate';
import type { FloorData } from '../src/types';

const useFixture = process.argv.includes('--fixture');
const dataDir = fileURLToPath(new URL('../../data/', import.meta.url));
let floors: FloorData[];
if (useFixture) floors = fixtureFloors;
else {
  floors = [];
  for (const id of ['ground', 'first', 'second', 'terrace']) {
    const p = dataDir + id + '.json';
    if (existsSync(p)) floors.push(JSON.parse(readFileSync(p, 'utf8')));
    else console.log(`(missing ${p})`);
  }
}
floors.sort((a, b) => a.elevation - b.elevation);
if (!floors.length) { console.log('no floors'); process.exit(1); }

const lint = lintFloors(floors);
for (const l of lint) console.log(`${l.level.toUpperCase().padEnd(5)} [${l.floor}] ${l.msg}`);

const t0 = performance.now();
const b = buildBuilding(floors);
const ms = performance.now() - t0;
let tris = 0, calls = 0;
for (const f of b.floors) {
  let ft = 0;
  for (const cat of Object.values(f.groups)) for (const g of Object.values(cat)) { ft += g.attributes.position.count / 3; calls++; }
  tris += ft;
  for (const w of f.warnings) console.log(`WARN  [${f.id}] ${w}`);
  console.log(`floor ${f.id.padEnd(8)} elev ${f.elevation.toFixed(3)} m  top ${f.top.toFixed(3)} m  tris ${ft}  rooms ${f.rooms.length}  collision tris ${(f.collision?.attributes.position.count ?? 0) / 3}  operables ${f.operables.length}`);
  for (const r of f.rooms) console.log(`        ${r.room.name.padEnd(22)} ${r.dims.w.toFixed(1)}" × ${r.dims.d.toFixed(1)}"  ${r.areaSqft.toFixed(1)} sqft`);
}
const sz = b.bounds.max.clone().sub(b.bounds.min);
console.log(`bounds ${sz.x.toFixed(3)} × ${sz.y.toFixed(3)} × ${sz.z.toFixed(3)} m  (= ${(sz.x / 0.0254).toFixed(1)}" × ${(sz.z / 0.0254).toFixed(1)}" plan)`);
console.log(`spawn ${b.spawn.pos.toArray().map((v) => v.toFixed(2)).join(', ')} yaw ${(b.spawn.yaw * 180 / Math.PI).toFixed(0)}°`);
console.log(`total tris ${tris}, merged meshes ${calls}, built in ${ms.toFixed(0)} ms`);
const errors = lint.filter((l) => l.level === 'error').length;
console.log(errors ? `${errors} lint errors` : 'lint OK');
process.exit(errors ? 2 : 0);
