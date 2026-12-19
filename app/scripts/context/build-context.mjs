// Neighbourhood context pipeline: open map data → compact, model-frame JSON for src/context.
//
//   node scripts/context/build-context.mjs [--cache <dir>] [--fetch]
//
// Inputs (cached raw downloads, NOT committed; default cache dir = scripts/context/.cache):
//   osm_map.json                 OpenStreetMap API 0.6 "map" call (roads, parks; © OpenStreetMap contributors, ODbL)
//   overture_buildings.geojson   Overture Maps buildings (OSM + Google Open Buildings + Microsoft ML footprints)
//                                overturemaps download --bbox=77.5225,12.9652,77.5365,12.9788 -f geojson --type=building -o <cache>/overture_buildings.geojson
// `--fetch` downloads osm_map.json itself and runs the `overturemaps` CLI if it is on PATH (or $OVERTUREMAPS_BIN).
//
// Output: app/src/context/data.json  — everything already transformed into the house model's plan frame
//   (metres; origin = SW outer corner of the house; +x = plan East, +y = plan North; the viewer uses Z = −y).
//
// All procedural decisions (storey counts, trees, poles, parked vehicles) are seeded → the output is deterministic.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const CACHE = path.resolve(arg('cache', path.join(HERE, '.cache')));
const OUT = path.resolve(HERE, '../../src/context/data.json');

// ------------------------------------------------------------------ frame
// Plot = SW corner plot of the block bounded by "3rd Main Road, Saraswathi Nagara" (west) and "3rd Cross Road" (south)
// (OSM names). The SW corner of the existing footprint on that plot (OSM way 1343977166) is the model origin.
export const ORIGIN = { lat: 12.971917, lng: 77.529394 };
/** True bearing (degrees clockwise from true North) of the plan's North axis: the street grid here runs N11.5°E. */
export const PLAN_NORTH_BEARING = 11.5;
const HOUSE = { x0: 0, y0: 0, x1: 10.49, y1: 12.07 };
const BBOX = { w: 77.5225, s: 12.9652, e: 77.5365, n: 12.9788 };
const R_DETAIL = 235;  // detailed ring radius (m)
const R_FAR = 560;     // simplified ring radius (m)
const R_ROADS = 275;

const MY = 110574, MX = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const TH = (PLAN_NORTH_BEARING * Math.PI) / 180, CT = Math.cos(TH), ST = Math.sin(TH);
const toModel = (lng, lat) => {
  const e = (lng - ORIGIN.lng) * MX, n = (lat - ORIGIN.lat) * MY;
  return [e * CT - n * ST, e * ST + n * CT];
};

// ------------------------------------------------------------------ utils
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash2 = (x, y) => { let h = (Math.round(x * 10) * 73856093) ^ (Math.round(y * 10) * 19349663); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; };
const r1 = (v) => Math.round(v * 10) / 10;
const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
const centroid = (p) => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; };
function pointInPoly(x, y, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
function distSeg(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
function simplify(p, tol) { // Douglas–Peucker on a closed ring (keeps ≥ 4 pts)
  if (p.length <= 4) return p;
  const keep = new Array(p.length).fill(false);
  let far = 0, fd = -1; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i; } }
  keep[0] = keep[far] = true;
  const rec = (a, b) => { let m = -1, md = tol; for (let i = a + 1; i < b; i++) { const d = distSeg(p[i][0], p[i][1], p[a][0], p[a][1], p[b % p.length][0], p[b % p.length][1]); if (d > md) { md = d; m = i; } } if (m > 0) { keep[m] = true; rec(a, m); rec(m, b); } };
  rec(0, far); rec(far, p.length);
  const out = p.filter((_, i) => keep[i]);
  return out.length >= 3 ? out : p;
}
const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// ------------------------------------------------------------------ fetch
if (process.argv.includes('--fetch')) {
  fs.mkdirSync(CACHE, { recursive: true });
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${BBOX.w},${BBOX.s},${BBOX.e},${BBOX.n}`;
  console.log('GET', url);
  const res = await fetch(url, { headers: { 'User-Agent': 'context-pipeline/1.0' } });
  if (!res.ok) throw new Error('OSM API ' + res.status);
  fs.writeFileSync(path.join(CACHE, 'osm_map.json'), Buffer.from(await res.arrayBuffer()));
  try {
    execFileSync(process.env.OVERTUREMAPS_BIN || 'overturemaps', ['download', `--bbox=${BBOX.w},${BBOX.s},${BBOX.e},${BBOX.n}`, '-f', 'geojson', '--type=building', '-o', path.join(CACHE, 'overture_buildings.geojson')], { stdio: 'inherit' });
  } catch (e) { console.warn('overturemaps CLI not available — put overture_buildings.geojson in the cache dir yourself:', e.message); }
}

const osm = JSON.parse(fs.readFileSync(path.join(CACHE, 'osm_map.json'), 'utf8'));
const ovt = JSON.parse(fs.readFileSync(path.join(CACHE, 'overture_buildings.geojson'), 'utf8'));

// ------------------------------------------------------------------ buildings
const SRC = { OpenStreetMap: 0, 'Google Open Buildings': 1, 'Microsoft ML Buildings': 2 };
const houseRing = [[HOUSE.x0, HOUSE.y0], [HOUSE.x1, HOUSE.y0], [HOUSE.x1, HOUSE.y1], [HOUSE.x0, HOUSE.y1]];
let blds = [];
const srcCount = { near: [0, 0, 0, 0], far: [0, 0, 0, 0] };
for (const f of ovt.features) {
  const g = f.geometry; if (!g) continue;
  const ring0 = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null;
  if (!ring0) continue;
  let p = ring0.slice(0, -1).map(([lng, lat]) => toModel(lng, lat));
  if (area(p) < 0) p.reverse();
  const a = area(p); if (a < 14) continue;
  const c = centroid(p); const d = Math.hypot(c[0] - 5.2, c[1] - 6);
  if (d > R_FAR) continue;
  const props = f.properties || {};
  const src = SRC[(props.sources || [])[0]?.dataset] ?? 0;
  blds.push({ p, a, c, d, src, floorsTag: props.num_floors || (props.height ? Math.round(props.height / 3) : 0) });
}
// the footprint that stands on our plot today is replaced by the house; neighbours are kept clear of the house walls
const GAP = 0.12;
blds = blds.filter((b) => {
  let inside = 0; for (const q of b.p) if (q[0] > HOUSE.x0 - 0.5 && q[0] < HOUSE.x1 - 0.6 && q[1] > HOUSE.y0 - 0.5 && q[1] < HOUSE.y1 - 0.6) inside++;
  if (inside >= 2 || pointInPoly(b.c[0], b.c[1], houseRing)) return false;
  return true;
});
for (const b of blds) {
  if (b.d > 40) continue;
  // east neighbour: keep west of nothing — push its vertices east of the house's east wall; north neighbour: north of the north wall
  const east = b.c[0] > HOUSE.x1 - 1 && b.c[1] > -2 && b.c[1] < HOUSE.y1 + 1;
  const north = b.c[1] > HOUSE.y1 - 1 && b.c[0] > -2 && b.c[0] < HOUSE.x1 + 1;
  for (const q of b.p) {
    if (east && q[0] < HOUSE.x1 + GAP) q[0] = HOUSE.x1 + GAP;
    if (north && q[1] < HOUSE.y1 + GAP) q[1] = HOUSE.y1 + GAP;
  }
  // frontage lines: nothing may stick out past the house's street faces next to it
  if (east) for (const q of b.p) if (q[1] < HOUSE.y0 + 0.0) q[1] = Math.max(q[1], HOUSE.y0 - 0.9);
  if (north) for (const q of b.p) if (q[0] < HOUSE.x0) q[0] = Math.max(q[0], HOUSE.x0 - 0.6);
}

// spatial hash of building edges (for clearance tests)
const CELL = 16; const grid = new Map();
const gk = (ix, iy) => ix * 100003 + iy;
function addEdge(ax, ay, bx, by, id) {
  const x0 = Math.floor(Math.min(ax, bx) / CELL), x1 = Math.floor(Math.max(ax, bx) / CELL), y0 = Math.floor(Math.min(ay, by) / CELL), y1 = Math.floor(Math.max(ay, by) / CELL);
  for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) { const k = gk(ix, iy); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push([ax, ay, bx, by, id]); }
}
blds.forEach((b, id) => { for (let i = 0; i < b.p.length; i++) { const q = b.p[i], r = b.p[(i + 1) % b.p.length]; addEdge(q[0], q[1], r[0], r[1], id); } });
for (let i = 0; i < 4; i++) { const q = houseRing[i], r = houseRing[(i + 1) % 4]; addEdge(q[0], q[1], r[0], r[1], -1); }
function nearEdges(x, y, rad) { const out = new Set(); const x0 = Math.floor((x - rad) / CELL), x1 = Math.floor((x + rad) / CELL), y0 = Math.floor((y - rad) / CELL), y1 = Math.floor((y + rad) / CELL); for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) for (const e of grid.get(gk(ix, iy)) || []) out.add(e); return out; }
/** distance from (x,y) along unit dir (dx,dy) to the first building edge, or Infinity (max range). */
function rayHit(x, y, dx, dy, max) {
  let best = Infinity;
  for (const [ax, ay, bx, by] of nearEdges(x + (dx * max) / 2, y + (dy * max) / 2, max / 2 + 1)) {
    const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - x) * ey - (ay - y) * ex) / den, u = ((ax - x) * dy - (ay - y) * dx) / den;
    if (t >= 0 && t <= max && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}
function clearance(x, y, max = 12) { let best = max; for (const [ax, ay, bx, by] of nearEdges(x, y, max)) { const d = distSeg(x, y, ax, ay, bx, by); if (d < best) best = d; } return best; }
function insideAnyBuilding(x, y) { for (const e of nearEdges(x, y, 1)) { const id = e[4]; if (id < 0) { if (x > HOUSE.x0 && x < HOUSE.x1 && y > HOUSE.y0 && y < HOUSE.y1) return true; } else if (pointInPoly(x, y, blds[id].p)) return true; } return false; }

// ------------------------------------------------------------------ roads
const nodes = new Map();
for (const e of osm.elements) if (e.type === 'node') nodes.set(e.id, toModel(e.lon, e.lat));
const CLASS = { residential: 0, living_street: 0, unclassified: 0, service: 1, tertiary: 2, tertiary_link: 2, secondary: 3, secondary_link: 3, primary: 3, primary_link: 3, footway: 4, path: 4, pedestrian: 4, steps: 4 };
const DEF_W = [6, 3.4, 9, 11.5, 1.8], MIN_W = [3.4, 2.6, 7, 9, 1.4], MAX_W = [9, 5, 11, 15, 2.5];
let roads = [];
for (const e of osm.elements) {
  if (e.type !== 'way' || !e.tags?.highway) continue;
  const cls = CLASS[e.tags.highway]; if (cls === undefined) continue;
  const pts = e.nodes.map((id) => ({ id, p: nodes.get(id) })).filter((q) => q.p);
  if (pts.length < 2) continue;
  if (!pts.some((q) => Math.hypot(q.p[0] - 5, q.p[1] - 6) < R_ROADS)) continue;
  roads.push({ id: e.id, cls, name: e.tags.name || '', pts });
}
// lateral recentring between the facing building rows + corridor width
const nodeAcc = new Map(); // id → [{nx, ny, m}]
for (const r of roads) {
  const P = r.pts.map((q) => q.p);
  const samples = []; // {s (arc length), dL, dR, nx, ny}
  let s0 = 0; r.cum = [0];
  for (let i = 0; i + 1 < P.length; i++) {
    const [ax, ay] = P[i], [bx, by] = P[i + 1]; const L = Math.hypot(bx - ax, by - ay); if (L < 1e-6) { r.cum.push(s0); continue; }
    const dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy, ny = dx;
    for (let t = 1.5; t < L; t += 3) { const x = ax + dx * t, y = ay + dy * t; samples.push({ s: s0 + t, dL: rayHit(x, y, nx, ny, 15), dR: rayHit(x, y, -nx, -ny, 15), nx, ny }); }
    s0 += L; r.cum.push(s0);
  }
  r.len = s0; r.samples = samples;
  const valid = samples.filter((q) => isFinite(q.dL) && isFinite(q.dR) && q.dL + q.dR > 3.2);
  r.corridor = valid.length >= 2 ? median(valid.map((q) => q.dL + q.dR)) : NaN;
  if (r.cls === 4) continue;
  for (let i = 0; i < P.length; i++) {
    const near = valid.filter((q) => Math.abs(q.s - r.cum[i]) < 24 && Math.abs(q.s - r.cum[i]) > 3);
    const use = near.length >= 2 ? near : valid;
    if (use.length < 2) continue;
    const m = Math.max(-4.5, Math.min(4.5, median(use.map((q) => (q.dL - q.dR) / 2))));
    // local normal at the vertex
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const id = r.pts[i].id; if (!nodeAcc.has(id)) nodeAcc.set(id, []); nodeAcc.get(id).push({ nx, ny, m });
  }
}
const nodeShift = new Map();
for (const [id, arr] of nodeAcc) { // least squares: S·n_i = m_i, with a little damping
  let a11 = 0.05, a12 = 0, a22 = 0.05, b1 = 0, b2 = 0;
  for (const { nx, ny, m } of arr) { a11 += nx * nx; a12 += nx * ny; a22 += ny * ny; b1 += nx * m; b2 += ny * m; }
  const det = a11 * a22 - a12 * a12; nodeShift.set(id, [(b1 * a22 - b2 * a12) / det, (a11 * b2 - a12 * b1) / det]);
}
for (const r of roads) {
  r.P = r.pts.map((q) => { const s = nodeShift.get(q.id) || [0, 0]; return [q.p[0] + s[0], q.p[1] + s[1]]; });
  const c = r.cls; let w;
  if (isFinite(r.corridor)) { const fp = r.corridor > 9.5 ? 1.5 : r.corridor > 6.5 ? 1.0 : 0.55; w = r.corridor - 2 * fp; } else w = DEF_W[c];
  r.w = Math.max(MIN_W[c], Math.min(MAX_W[c], w));
}
// The two streets at the plot are pinned so that the house's street faces meet them exactly as the plan expects:
// west road ("3rd Main Road", OSM way 169983275): 8.0 m carriageway, its east edge 1.4 m (paver footpath) from the west face (x = 0);
// south road ("3rd Cross Road", OSM way 137930180): 6.8 m carriageway, its north edge 1.1 m (drain-slab strip) from the south face (y = 0).
const WEST_WAY = 169983275, SOUTH_WAY = 137930180, WEST_X = -5.4, SOUTH_Y = -4.5;
{
  const pin = new Map();
  const west = roads.find((r) => r.id === WEST_WAY), south = roads.find((r) => r.id === SOUTH_WAY);
  if (!west || !south) throw new Error('plot roads not found in the OSM extract');
  west.w = 8.0; south.w = 6.8;
  west.pts.forEach((q, i) => { const P = west.P[i]; if (P[1] > -62 && P[1] < 64) pin.set(q.id, [WEST_X, P[1]]); });
  south.pts.forEach((q, i) => { const P = south.P[i]; if (P[0] < 140) pin.set(q.id, [pin.has(q.id) ? WEST_X : P[0], SOUTH_Y]); });
  for (const r of roads) r.pts.forEach((q, i) => { const v = pin.get(q.id); if (v) r.P[i] = [v[0], v[1]]; });
}
const dbg = [];
for (const r of roads) {
  if (r.cls === 4) continue;
  for (let i = 0; i + 1 < r.P.length; i++) {
    const [ax, ay] = r.P[i], [bx, by] = r.P[i + 1];
    const dW = distSeg(0, 6, ax, ay, bx, by), dS = distSeg(5.2, 0, ax, ay, bx, by);
    if (dW < 12 && Math.abs(bx - ax) < Math.abs(by - ay)) dbg.push(`WEST road way ${r.id} "${r.name}" seg x=${r1((ax + bx) / 2)} w=${r1(r.w)} corridor=${r1(r.corridor)}`);
    if (dS < 12 && Math.abs(bx - ax) > Math.abs(by - ay)) dbg.push(`SOUTH road way ${r.id} "${r.name}" seg y=${r1((ay + by) / 2)} w=${r1(r.w)} corridor=${r1(r.corridor)}`);
  }
}
console.log(dbg.join('\n'));

// road helpers on final geometry
const carriage = roads.filter((r) => r.cls !== 4);
function roadDist(x, y, skip) { // signed-ish: distance to nearest carriageway EDGE (negative = on asphalt)
  let best = Infinity;
  for (const r of carriage) { if (r === skip) continue; for (let i = 0; i + 1 < r.P.length; i++) { const d = distSeg(x, y, r.P[i][0], r.P[i][1], r.P[i + 1][0], r.P[i + 1][1]) - r.w / 2; if (d < best) best = d; } }
  return best;
}
// junction nodes (shared by ≥ 2 ways, or ≥ 3 segments)
const nodeUse = new Map();
for (const r of carriage) r.pts.forEach((q, i) => nodeUse.set(q.id, (nodeUse.get(q.id) || 0) + (i === 0 || i === r.pts.length - 1 ? 1 : 2)));
const junctions = [];
for (const r of carriage) r.pts.forEach((q, i) => { if (nodeUse.get(q.id) >= 3) junctions.push(r.P[i]); });
const junctionDist = (x, y) => { let b = Infinity; for (const j of junctions) { const d = Math.hypot(x - j[0], y - j[1]); if (d < b) b = d; } return b; };

// ------------------------------------------------------------------ keep footprints off the carriageways
// ML-derived footprints (and the odd hand-traced one) can overlap a street by a few metres; slide such a building straight
// back from the road until every corner is 0.9 m behind the carriageway edge (buildings merely close to the kerb are left alone).
{
  let moved = 0;
  const nearestOnRoad = (x, y) => { let best = null, bd = Infinity; for (const r of carriage) for (let i = 0; i + 1 < r.P.length; i++) { const [ax, ay] = r.P[i], [bx, by] = r.P[i + 1]; const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); const qx = ax + dx * t, qy = ay + dy * t, d = Math.hypot(x - qx, y - qy) - r.w / 2; if (d < bd) { bd = d; best = [qx, qy]; } } return { q: best, d: bd }; };
  for (const b of blds) {
    if (b.d > R_DETAIL + 20) continue;
    let did = false;
    for (let it = 0; it < 4; it++) {
      let worst = 0, vec = null;
      const pts = [...b.p, ...b.p.map((q, i) => { const r = b.p[(i + 1) % b.p.length]; return [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2]; })];
      for (const q of pts) { const n = nearestOnRoad(q[0], q[1]); const pen = 0.9 - n.d; if (pen > worst && n.q) { const l = Math.hypot(b.c[0] - n.q[0], b.c[1] - n.q[1]) || 1; worst = pen; vec = [(b.c[0] - n.q[0]) / l, (b.c[1] - n.q[1]) / l]; } }
      if (!vec || worst < (it === 0 ? 0.75 : 0.05)) break; // only buildings that really stand on the asphalt (≥ ~0.15 m in)
      for (const q of b.p) { q[0] += vec[0] * worst; q[1] += vec[1] * worst; }
      b.c = centroid(b.p); did = true;
    }
    if (did) moved++;
  }
  grid.clear();
  blds.forEach((b, id) => { for (let i = 0; i < b.p.length; i++) { const q = b.p[i], r = b.p[(i + 1) % b.p.length]; addEdge(q[0], q[1], r[0], r[1], id); } });
  for (let i = 0; i < 4; i++) { const q = houseRing[i], r = houseRing[(i + 1) % 4]; addEdge(q[0], q[1], r[0], r[1], -1); }
  console.log('buildings slid back off carriageways:', moved);
}

// ------------------------------------------------------------------ procedural infill of unmapped plots
// West of 3rd Main Road the footprint datasets have gaps although the area is fully built up; fill free frontage along
// residential streets with plots in the style of the block (src = 3). Nothing is invented within 80 m of the house.
{
  const rnd = mulberry32(31337); let added = 0;
  const greensRaw = [];
  for (const e of osm.elements) { if (e.type !== 'way') continue; const t = e.tags || {}; if (!(t.leisure || t.landuse === 'recreation_ground' || t.landuse === 'religious' || t.landuse === 'education' || t.natural || t.amenity)) continue; const p = e.nodes.slice(0, -1).map((id) => nodes.get(id)).filter(Boolean); if (p.length >= 3) greensRaw.push(p); }
  const blocked = (x, y) => insideAnyBuilding(x, y) || clearance(x, y, 1.2) < 0.7 || roadDist(x, y) < 0.9 || greensRaw.some((g) => pointInPoly(x, y, g));
  for (const r of carriage) {
    if (r.cls !== 0) continue;
    for (const side of [1, -1]) {
      let s = 0, next = 2 + rnd() * 4;
      for (let i = 0; i + 1 < r.P.length; i++) {
        const [ax, ay] = r.P[i], [bx, by] = r.P[i + 1]; const L = Math.hypot(bx - ax, by - ay); if (L < 1e-6) continue;
        const dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy * side, ny = dx * side;
        while (next < s + L) {
          const t = next - s; const w = 7.2 + rnd() * 3, dp = 9.5 + rnd() * 4, set = r.w / 2 + 1.3 + rnd() * 0.5;
          next += 1.2;
          const cx = ax + dx * (t + w / 2) + nx * (set + dp / 2), cy = ay + dy * (t + w / 2) + ny * (set + dp / 2);
          const dc = Math.hypot(cx - 5, cy - 6);
          if (dc < 80 || dc > R_FAR - 5 || t + w > L + 2) continue;
          let ok = true;
          for (let u = 0; u <= 4 && ok; u++) for (let v = 0; v <= 5 && ok; v++) { const px = ax + dx * (t + (w * u) / 4) + nx * (set + (dp * v) / 5), py = ay + dy * (t + (w * u) / 4) + ny * (set + (dp * v) / 5); if (blocked(px, py)) ok = false; }
          if (!ok) continue;
          const c0 = [ax + dx * t + nx * set, ay + dy * t + ny * set];
          let p = [c0, [c0[0] + dx * w, c0[1] + dy * w], [c0[0] + dx * w + nx * dp, c0[1] + dy * w + ny * dp], [c0[0] + nx * dp, c0[1] + ny * dp]];
          if (area(p) < 0) p.reverse();
          const id = blds.length; blds.push({ p, a: w * dp, c: [cx, cy], d: dc, src: 3, floorsTag: 0 });
          for (let k = 0; k < 4; k++) addEdge(p[k][0], p[k][1], p[(k + 1) % 4][0], p[(k + 1) % 4][1], id);
          added++; next = t + s + w + 0.25 + (rnd() < 0.15 ? 2 + rnd() * 8 : 0);
        }
        s += L;
      }
    }
  }
  console.log('procedural infill plots:', added);
}

// ------------------------------------------------------------------ storeys & building flags
// Locality (seen on site imagery, hand-encoded): dense 2–4 storey RCC houses, zero side setbacks, the odd apartment block;
// mixed-use with ground-floor shops along the wider N–S road west of the plot.
function nearestRoad(x, y) { let best = null, bd = Infinity; for (const r of carriage) for (let i = 0; i + 1 < r.P.length; i++) { const d = distSeg(x, y, r.P[i][0], r.P[i][1], r.P[i + 1][0], r.P[i + 1][1]); if (d < bd) { bd = d; best = r; } } return { r: best, d: bd }; }
for (const b of blds) {
  const rnd = mulberry32(hash2(b.c[0], b.c[1]));
  const u = rnd(); let f;
  if (b.floorsTag) f = b.floorsTag;
  else if (b.a < 38) f = u < 0.55 ? 1 : 2;
  else if (b.a < 70) f = u < 0.12 ? 1 : u < 0.55 ? 2 : u < 0.92 ? 3 : 4;
  else if (b.a < 190) f = u < 0.04 ? 1 : u < 0.27 ? 2 : u < 0.74 ? 3 : u < 0.96 ? 4 : 5;
  else if (b.a < 420) f = u < 0.18 ? 2 : u < 0.55 ? 3 : u < 0.88 ? 4 : 5;
  else f = u < 0.35 ? 2 : u < 0.8 ? 3 : 4;
  b.f = Math.max(1, Math.min(6, f));
  b.flags = 0;
  const nr = nearestRoad(b.c[0], b.c[1]);
  if (nr.r && (nr.r.cls >= 2 || nr.r.w >= 8) && nr.d < nr.r.w / 2 + 14 && rnd() < 0.75) b.flags |= 1; // ground-floor shops
  if (b.a > 420) b.flags |= 2; // institutional / hall
}
// hand overrides for the buildings around the plot (storeys counted on street-level reference imagery, Feb 2026)
const OVERRIDES = [
  { at: [16, 6], f: 3 },            // east neighbour on 3rd Cross
  { at: [4, 19], f: 3 },            // north neighbour on 3rd Main
  { at: [3, -15], f: 3, flags: 1 }, // across 3rd Cross, corner (shops at ground, green columns)
  { at: [12, -15], f: 3 },          // across 3rd Cross (blue/white house)
  { at: [22, -15], f: 2 },
  { at: [-17, 0], f: 2, flags: 2 }, // hall / police-station building across 3rd Main
];
for (const o of OVERRIDES) { let best = null, bd = 9; for (const b of blds) { const d = Math.hypot(b.c[0] - o.at[0], b.c[1] - o.at[1]); if (d < bd) { bd = d; best = b; } } if (best) { best.f = o.f; if (o.flags !== undefined) best.flags = o.flags; } else console.warn('override not matched', o.at); }

// street-facing edge mask (bit i = edge i→i+1 faces a carriageway within reach)
for (const b of blds) {
  b.p = simplify(b.p, 0.35);
  if (area(b.p) < 0) b.p.reverse();
  b.mask = 0;
  if (b.d > R_DETAIL) continue;
  for (let i = 0; i < b.p.length && i < 30; i++) {
    const [ax, ay] = b.p[i], [bx, by] = b.p[(i + 1) % b.p.length]; const L = Math.hypot(bx - ax, by - ay); if (L < 2.2) continue;
    const nx = (by - ay) / L, ny = -(bx - ax) / L; // outward normal of a CCW ring
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    // open space in front (no other building within 3 m) and asphalt within 6 m
    const open = rayHit(mx + nx * 0.2, my + ny * 0.2, nx, ny, 12);
    if (open < 3) continue;
    for (let t = 0.5; t <= 6.5; t += 1) if (roadDist(mx + nx * t, my + ny * t) < 0) { b.mask |= 1 << i; break; }
  }
}

// ------------------------------------------------------------------ green areas
const greens = [];
for (const e of osm.elements) {
  if (e.type !== 'way') continue; const t = e.tags || {};
  const kind = t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'playground' ? 1 : t.landuse === 'recreation_ground' || t.landuse === 'grass' || t.natural === 'scrub' || t.natural === 'wood' || t.leisure === 'pitch' ? 2 : 0;
  if (!kind) continue;
  const p = e.nodes.slice(0, -1).map((id) => nodes.get(id)).filter(Boolean); if (p.length < 3) continue;
  const c = centroid(p); if (Math.hypot(c[0], c[1]) > R_FAR) continue;
  greens.push({ kind, p: simplify(p, 0.6), c });
}
const inGreen = (x, y) => greens.some((g) => pointInPoly(x, y, g.p));

// ------------------------------------------------------------------ trees
// species: 0 = medium street tree (honge / pongamia-like, dense round crown), 1 = large rain-tree-like spreading crown,
//          2 = coconut palm, 3 = small ornamental (compound/footpath)
const trees = [];
const nearHouseFront = (x, y, pad) => x > HOUSE.x0 - pad && x < HOUSE.x1 + 1.5 && y > HOUSE.y0 - pad && y < HOUSE.y1 + 1.5;
const tooClose = (x, y, d) => trees.some((t) => Math.hypot(t[0] - x, t[1] - y) < d);
{
  const rnd = mulberry32(20261111);
  // street trees along both sides
  for (const r of carriage) {
    if (r.cls === 1 && rnd() < 0.6) continue;
    for (const side of [1, -1]) {
      let next = 4 + rnd() * 14, s = 0;
      for (let i = 0; i + 1 < r.P.length; i++) {
        const [ax, ay] = r.P[i], [bx, by] = r.P[i + 1]; const L = Math.hypot(bx - ax, by - ay); if (L < 1e-6) continue;
        const dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy * side, ny = dx * side;
        while (next < s + L) {
          const t = next - s; next += (r.w > 8 ? 11 : 13) + rnd() * 16;
          if (rnd() < 0.3) continue;
          const off = r.w / 2 + 0.45 + rnd() * 0.25;
          const x = ax + dx * t + nx * off, y = ay + dy * t + ny * off;
          const d = Math.hypot(x - 5, y - 6); if (d > R_DETAIL - 4) continue;
          if (nearHouseFront(x, y, 3.2)) continue;
          if (insideAnyBuilding(x, y) || clearance(x, y, 3) < 0.55) continue;
          if (roadDist(x, y, r) < 0.35 || junctionDist(x, y) < r.w / 2 + 3.5) continue;
          if (tooClose(x, y, 6)) continue;
          const u = rnd(); const big = r.w >= 8 ? 0.4 : 0.1;
          const sp = u < big ? 1 : u < 0.9 ? 0 : 3;
          const h = sp === 1 ? 11 + rnd() * 4.5 : sp === 0 ? 6.2 + rnd() * 3.2 : 3.6 + rnd() * 1.6;
          trees.push([x, y, sp, h]);
        }
        s += L;
      }
    }
  }
  // parks and green patches
  for (const g of greens) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of g.p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (let x = x0; x < x1; x += 7.5) for (let y = y0; y < y1; y += 7.5) {
      const px = x + rnd() * 6, py = y + rnd() * 6; if (!pointInPoly(px, py, g.p) || rnd() < 0.3) continue;
      if (Math.hypot(px, py) > R_DETAIL - 4 || insideAnyBuilding(px, py) || clearance(px, py, 3) < 1.5 || roadDist(px, py) < 0.6 || tooClose(px, py, 5)) continue;
      const u = rnd(); const sp = u < 0.35 ? 1 : u < 0.85 ? 0 : 2;
      trees.push([px, py, sp, sp === 1 ? 11 + rnd() * 5 : sp === 0 ? 6.5 + rnd() * 3.5 : 9 + rnd() * 4]);
    }
  }
  // open compounds / vacant corners: trees and coconut palms wherever there is room between buildings
  for (let x = -R_DETAIL; x < R_DETAIL; x += 8) for (let y = -R_DETAIL; y < R_DETAIL; y += 8) {
    const px = x + rnd() * 7, py = y + rnd() * 7; const u = rnd(), v = rnd(), hh = rnd();
    if (Math.hypot(px - 5, py - 6) > R_DETAIL - 4 || nearHouseFront(px, py, 4)) continue;
    if (insideAnyBuilding(px, py)) continue;
    const cl = clearance(px, py, 8); if (cl < 2.2 || roadDist(px, py) < 0.8) continue;
    if (u > (cl > 5 ? 0.8 : 0.45) || tooClose(px, py, cl > 5 ? 6.5 : 5)) continue;
    const sp = cl > 5 ? (v < 0.4 ? 1 : v < 0.75 ? 0 : 2) : v < 0.45 ? 2 : v < 0.8 ? 0 : 3;
    trees.push([px, py, sp, sp === 1 ? 11 + hh * 5 : sp === 0 ? 6 + hh * 3.5 : sp === 2 ? 8.5 + hh * 4.5 : 3.5 + hh * 1.5]);
  }
}

// Trees seen on the two streets at the plot (hand-placed from street-level reference; positions approximate): a big shade
// tree across 3rd Main Road in front of the compound opposite, street trees on the footpath strips either side of the
// plot (never in front of the house itself), coconut palms inside the compound to the west.
{
  const HAND = [[-10.3, 3.2, 1, 12.5], [-10.3, 17.5, 0, 8.2], [-0.72, 21.5, 0, 7.6], [-0.75, -13.2, 0, 7.2], [14.6, -0.6, 0, 7.4], [9.2, -8.5, 3, 4.6],
    [25.5, -8.5, 0, 6.8], [34, -0.6, 3, 4.4], [-13.5, 29, 2, 11], [-12.2, -21, 2, 10], [-0.75, 44, 1, 12], [-10.3, 48, 0, 7.8]];
  for (const h of HAND) {
    if (insideAnyBuilding(h[0], h[1])) { console.warn('hand tree inside a building, skipped', h); continue; }
    for (let i = trees.length - 1; i >= 0; i--) if (Math.hypot(trees[i][0] - h[0], trees[i][1] - h[1]) < (h[2] === 1 ? 8 : 5)) trees.splice(i, 1);
    trees.push(h);
  }
}

// ------------------------------------------------------------------ utility poles (chains → wires) and street lights
const poleChains = []; // each: [x0,y0, x1,y1, ...] consecutive poles joined by wires
{
  const rnd = mulberry32(777);
  for (const r of carriage) {
    if (r.cls === 1) continue;
    let side = rnd() < 0.5 ? 1 : -1; const chain = [];
    if (r.id === WEST_WAY || r.id === SOUTH_WAY) { // keep the overhead lines on the far side of the two streets at the plot
      let bi = 0, bd = Infinity; for (let i = 0; i + 1 < r.P.length; i++) { const d = distSeg(5.2, 6, r.P[i][0], r.P[i][1], r.P[i + 1][0], r.P[i + 1][1]); if (d < bd) { bd = d; bi = i; } }
      const [ax, ay] = r.P[bi], [bx, by] = r.P[bi + 1], L = Math.hypot(bx - ax, by - ay), mx = (ax + bx) / 2, my = (ay + by) / 2, nx = -(by - ay) / L, ny = (bx - ax) / L;
      side = Math.hypot(mx + nx - 5.2, my + ny - 6) > Math.hypot(mx - nx - 5.2, my - ny - 6) ? 1 : -1;
    }
    let next = 6 + rnd() * 10, s = 0;
    for (let i = 0; i + 1 < r.P.length; i++) {
      const [ax, ay] = r.P[i], [bx, by] = r.P[i + 1]; const L = Math.hypot(bx - ax, by - ay); if (L < 1e-6) continue;
      const dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy * side, ny = dx * side;
      while (next < s + L) {
        const t = next - s; next += 24 + rnd() * 8;
        const off = r.w / 2 + 0.3;
        let x = ax + dx * t + nx * off, y = ay + dy * t + ny * off;
        if (Math.hypot(x - 5, y - 6) > 150) continue;
        if (nearHouseFront(x, y, 2.2)) { // slide along the road until clear of the house frontage (keeps the wire run continuous)
          let ok = false;
          for (const dt of [3, -3, 6, -6, 9, -9, 12, -12]) { const xx = x + dx * dt, yy = y + dy * dt; if (!nearHouseFront(xx, yy, 2.2) && !insideAnyBuilding(xx, yy)) { x = xx; y = yy; ok = true; break; } }
          if (!ok) continue;
        }
        if (insideAnyBuilding(x, y) || roadDist(x, y, r) < 0.2) continue;
        if (trees.some((q) => Math.hypot(q[0] - x, q[1] - y) < 1.2)) continue;
        chain.push(r1(x), r1(y));
      }
      s += L;
    }
    if (chain.length >= 2) poleChains.push(chain);
  }
}

// ------------------------------------------------------------------ parked vehicles
// kind: 0 hatchback, 1 sedan, 2 SUV, 3 scooter, 4 motorbike, 5 auto-rickshaw
const vehicles = [];
{
  const rnd = mulberry32(4242);
  const frontage = (x, y) => (x > -4.2 && x < 0.5 && y > -2.5 && y < HOUSE.y1 + 1.5) || (x > -2.5 && x < HOUSE.x1 + 1.5 && y > -4.2 && y < 0.5);
  for (const r of carriage) {
    if (r.w < 4.6) continue;
    for (const side of [1, -1]) {
      if (r.w < 6.2 && side < 0) continue;
      let next = 3 + rnd() * 20, s = 0;
      for (let i = 0; i + 1 < r.P.length; i++) {
        const [ax, ay] = r.P[i], [bx, by] = r.P[i + 1]; const L = Math.hypot(bx - ax, by - ay); if (L < 1e-6) continue;
        const dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy * side, ny = dx * side;
        while (next < s + L) {
          const t = next - s; const u = rnd();
          const kind = u < 0.2 ? 0 : u < 0.33 ? 1 : u < 0.45 ? 2 : u < 0.72 ? 3 : u < 0.92 ? 4 : 5;
          const two = kind === 3 || kind === 4;
          next += (two ? 3 : 9) + rnd() * (r.w > 7.5 ? 22 : 40);
          const half = two ? 0.42 : kind === 5 ? 0.72 : 0.92;
          const off = r.w / 2 - half - 0.12 - rnd() * 0.12;
          const x = ax + dx * t + nx * off, y = ay + dy * t + ny * off;
          if (Math.hypot(x - 5, y - 6) > 100 || frontage(x, y)) continue;
          if (junctionDist(x, y) < r.w / 2 + 5.5) continue;
          if (vehicles.some((v) => Math.hypot(v[0] - x, v[1] - y) < (two ? 1.6 : 5.6))) continue;
          if (clearance(x, y, 3) < 1.0) continue;
          // heading: along the road (cars keep left → face along +dir on the left side); two-wheelers park at an angle
          let ang = Math.atan2(dy, dx) + (side > 0 ? Math.PI : 0);
          if (two) ang += (side > 0 ? -1 : 1) * (0.9 + rnd() * 0.5); else ang += (rnd() - 0.5) * 0.06;
          vehicles.push([r1(x), r1(y), Math.round((ang * 180) / Math.PI), kind, Math.floor(rnd() * 1000)]);
        }
        s += L;
      }
    }
  }
}

// the row of two-wheelers that is always parked across 3rd Main Road, opposite the plot
{
  const rnd = mulberry32(8080);
  for (let i = 0; i < 6; i++) {
    const x = -8.85 + rnd() * 0.15, y = -4.6 + i * 1.05 + rnd() * 0.2;
    if (trees.some((t) => Math.hypot(t[0] - x, t[1] - y) < 0.9)) continue;
    vehicles.push([r1(x), r1(y), Math.round(160 + rnd() * 40), rnd() < 0.55 ? 3 : 4, Math.floor(rnd() * 1000)]);
  }
}

// ------------------------------------------------------------------ far ring (oriented boxes) + far tree masses
function obb(p) { // minimum-area rectangle over edge directions
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length]; const L = Math.hypot(bx - ax, by - ay); if (L < 0.5) continue;
    const ux = (bx - ax) / L, uy = (by - ay) / L; let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of p) { const u = x * ux + y * uy, v = -x * uy + y * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) { const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2; best = { A, cx: cu * ux - cv * uy, cy: cu * uy + cv * ux, w: u1 - u0, d: v1 - v0, ang: Math.atan2(uy, ux) }; }
  }
  return best;
}
const near = [], far = [];
for (const b of blds) {
  if (b.d <= R_DETAIL) { srcCount.near[b.src]++; near.push([b.f, b.flags, b.mask, b.src, ...b.p.flatMap((q) => [Math.round(q[0] * 10), Math.round(q[1] * 10)])]); }
  else { srcCount.far[b.src]++; const o = obb(b.p); if (!o) continue; let deg = Math.round((o.ang * 180) / Math.PI); deg = ((deg % 180) + 180) % 180; far.push([Math.round(o.cx), Math.round(o.cy), Math.round(o.w * 2) / 2, Math.round(o.d * 2) / 2, deg, b.f]); }
}
const farTrees = [];
{
  const rnd = mulberry32(99);
  for (let i = 0; i < 2600 && farTrees.length < 620; i++) {
    const a = rnd() * Math.PI * 2, rr = R_DETAIL + 2 + Math.sqrt(rnd()) * (R_FAR - R_DETAIL - 10); const x = 5 + Math.cos(a) * rr, y = 6 + Math.sin(a) * rr;
    const big = rnd();
    if (insideAnyBuilding(x, y)) continue;
    farTrees.push([Math.round(x), Math.round(y), Math.round(7 + big * 9)]);
  }
}

// ------------------------------------------------------------------ write
const out = {
  meta: {
    origin: ORIGIN, planNorthBearingDeg: PLAN_NORTH_BEARING, rDetail: R_DETAIL, rFar: R_FAR,
    sources: 'Roads/parks: © OpenStreetMap contributors (ODbL). Building footprints: Overture Maps Foundation (OpenStreetMap, Google Open Buildings, Microsoft ML Buildings). Storeys, trees, poles, vehicles: procedural (seeded).',
    units: 'plan metres, origin = SW corner of the house, +x plan East, +y plan North. near[]: [floors, flags(1 shops, 2 institutional), streetEdgeMask, src(0 OSM,1 Google Open Buildings,2 Microsoft,3 procedural infill), x,y… in decimetres]. far[]: [cx, cy, w, d, angDeg, floors]. roads[].p in metres. trees: [x, y, species, height]. vehicles: [x, y, headingDeg, kind, seed].',
  },
  roads: roads.map((r) => ({ c: r.cls, w: r1(r.w), n: r.name, p: r.P.flatMap((q) => [r1(q[0]), r1(q[1])]) })),
  greens: greens.filter((g) => Math.hypot(g.c[0], g.c[1]) < R_DETAIL + 60).map((g) => ({ k: g.kind, p: g.p.flatMap((q) => [r1(q[0]), r1(q[1])]) })),
  near, far,
  trees: trees.map((t) => [r1(t[0]), r1(t[1]), t[2], r1(t[3])]),
  farTrees,
  poles: poleChains,
  vehicles,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${OUT}  ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
console.log(`near buildings ${near.length} (OSM ${srcCount.near[0]}, Google Open Buildings ${srcCount.near[1]}, Microsoft ${srcCount.near[2]}, procedural ${srcCount.near[3]}), far ${far.length} (OSM ${srcCount.far[0]}, GOB ${srcCount.far[1]}, MS ${srcCount.far[2]}, procedural ${srcCount.far[3]})`);
console.log(`roads ${roads.length}, greens ${out.greens.length}, trees ${trees.length}, far trees ${farTrees.length}, pole chains ${poleChains.length} (${poleChains.reduce((s, c) => s + c.length / 2, 0)} poles), vehicles ${vehicles.length}`);
