// Generates a schema-valid synthetic fixture (NOT the real building) for developing check.mjs.
// node checker/fixtures/make.mjs  -> checker/fixtures/{ground,first,second,terrace}.json
// The layout is schematic: correct outline, storeys, lift, stairs, every drawing room label and
// every drawing tag as an opening; rooms are shelf-packed (positions are not the real plan).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const EO = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'expected_openings.json'), 'utf8')).items;
const ER = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'expected_rooms.json'), 'utf8')).items;
const FL = [['ground', 'Ground Floor', 1, 0, 120, 0], ['first', 'First Floor', 2, 120, 132, 5], ['second', 'Second Floor', 3, 252, 120, 5], ['terrace', 'Terrace Floor', 4, 372, 120, 5]];
const rect = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const ftin = (v) => `${Math.floor(v / 12)}'${v % 12}"`;
for (const [id, name, page, elevation, height, slabThickness] of FL) {
  const walls = [
    { id: 'wS', a: [3, 3], b: [410, 3], t: 6, kind: 'external' }, { id: 'wE', a: [410, 3], b: [410, 472], t: 6, kind: 'external' },
    { id: 'wN', a: [410, 472], b: [3, 472], t: 6, kind: 'external' }, { id: 'wW', a: [3, 472], b: [3, 3], t: 6, kind: 'external' },
    // lift shaft 60 x 70 clear at x 330..390, y 380..450 (4" walls)
    { id: 'wL1', a: [328, 378], b: [392, 378], t: 4, kind: 'internal' }, { id: 'wL2', a: [392, 378], b: [392, 452], t: 4, kind: 'internal' },
    { id: 'wL3', a: [392, 452], b: [328, 452], t: 4, kind: 'internal' }, { id: 'wL4', a: [328, 452], b: [328, 378], t: 4, kind: 'internal' },
  ];
  // rooms: every drawing label on this page (shelf packed inside x 10..320, y 10..; lift placed in shaft)
  const rooms = []; let x = 10, y = 10, rowH = 0;
  ER.filter((r) => r.page === page).forEach((r, i) => {
    if (r.name === 'LIFT') { rooms.push({ id: `r${i}`, name: r.name, label: r.label, labelDims: r.dims, poly: rect(330, 380, 60, 70), floor: 'tile' }); return; }
    let [w, d] = r.dims; if (w > 300) [w, d] = [d, w];
    if (x + w > 320) { x = 10; y += rowH + 2; rowH = 0; }
    if (y + d > 465) { x = 10; y = 10; rowH = 0; } // overflow: overlap other rooms (synthetic fixture)
    rooms.push({ id: `r${i}`, name: r.name, label: r.label, labelDims: r.dims, poly: rect(x, y, w, d), floor: r.name === 'PARKING' ? 'parking' : 'tile' });
    x += w + 2; rowH = Math.max(rowH, d);
  });
  // openings: one per drawing tag annotation, laid out along the external walls
  const openings = []; let wi = 0, pos = 10;
  EO.filter((e) => e.page === page).forEach((e, i) => {
    const L = [407, 469, 407, 469][wi];
    if (pos + e.width + 10 > L) { wi++; pos = 10; }
    openings.push({ id: `o${i}`, wall: walls[wi].id, type: e.kind, tag: e.tag, at: pos + e.width / 2, width: e.width, sill: e.sill, head: e.head });
    pos += e.width + 10;
  });
  const steps = Array.from({ length: 21 }, (_, i) => ({ poly: rect(330, 20 + i * 10, 40, 10), top: Math.round((height * (i + 1) / 21) * 1000) / 1000 }));
  const data = { id, name, page, elevation, height, slabThickness, registration: null, walls, columns: [], openings, rooms,
    slab: { poly: rect(0, 0, 413, 475), holes: [rect(330, 20, 40, 210), rect(330, 380, 60, 70)] },
    stairs: [{ id: 's1', steps }], lift: { poly: rect(330, 380, 60, 70) }, railings: [], furniture: [], labels: [],
    assumptions: ['SYNTHETIC FIXTURE for checker development'], discrepancies: [] };
  fs.writeFileSync(path.join(HERE, `${id}.json`), JSON.stringify(data, null, 1));
  console.log(id, rooms.length, 'rooms', openings.length, 'openings', ftin(height));
}
