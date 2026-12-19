// @ts-nocheck — standalone dev script: npx tsx scripts/check-placement.mts (furniture vs rooms, walls, doors, slabs)
// Placement checker for src/interior.ts. Run from app/:  npx tsx <this file> [--verbose]
// Checks every item footprint against: floor slab outline (minus holes), walls (centreline ± t/2, door openings removed),
// columns, stairs, lift shaft, railings, door clearances (opening width × 36" on both sides, 24" for sliding doors),
// other items, and walkway connectivity (a 22"-wide body must be able to reach every door from the lift landing).
import fs from 'node:fs';
import path from 'node:path';

const APP = process.cwd();
const { interior } = await import(path.join(APP, 'src/interior.ts'));
const verbose = process.argv.includes('--verbose');

type P = [number, number];
interface Rect { x0: number; y0: number; x1: number; y1: number }
const TOL = 0.3;
const rectOf = (cx: number, cy: number, w: number, d: number, rot = 0): Rect => {
  const a = (rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const hx = (w * c + d * s) / 2, hy = (w * s + d * c) / 2;
  return { x0: cx - hx, y0: cy - hy, x1: cx + hx, y1: cy + hy };
};
const hit = (a: Rect, b: Rect, tol = TOL) => a.x0 < b.x1 - tol && a.x1 > b.x0 + tol && a.y0 < b.y1 - tol && a.y1 > b.y0 + tol;
const inPoly = (x: number, y: number, poly: P[]) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const bbox = (poly: P[]): Rect => ({ x0: Math.min(...poly.map((p) => p[0])), y0: Math.min(...poly.map((p) => p[1])), x1: Math.max(...poly.map((p) => p[0])), y1: Math.max(...poly.map((p) => p[1])) });
const fmt = (r: Rect) => `[${r.x0.toFixed(1)}..${r.x1.toFixed(1)}]×[${r.y0.toFixed(1)}..${r.y1.toFixed(1)}]`;
/** sample points of a rect (corners pulled in by e, edge mids, centre) */
const samples = (r: Rect, e = 0.6): P[] => {
  const xs = [r.x0 + e, (r.x0 + r.x1) / 2, r.x1 - e], ys = [r.y0 + e, (r.y0 + r.y1) / 2, r.y1 - e];
  return xs.flatMap((x) => ys.map((y) => [x, y] as P));
};

// item categories
const MOUNTED = new Set(['art', 'clock', 'curtain', 'blind', 'mirror', 'wall_shelf', 'wall_light', 'ac', 'towel_rail', 'geyser', 'shower', 'fan', 'downlights', 'pendant', 'flush_light']);
const FLAT = new Set(['rug']);
const NICHE = new Set(['bay_seat']); // sits inside a wall opening on purpose

let errors = 0, warnings = 0;
const err = (floor: string, msg: string) => { errors++; console.log(`  ✗ [${floor}] ${msg}`); };
const warn = (floor: string, msg: string) => { warnings++; console.log(`  ! [${floor}] ${msg}`); };

for (const id of ['ground', 'first', 'second', 'terrace']) {
  const f = JSON.parse(fs.readFileSync(path.join(APP, '../data', `${id}.json`), 'utf8'));
  const items: any[] = interior[id] ?? [];
  console.log(`\n=== ${id}: ${items.length} items`);
  const plate: P[] = f.slab?.plate ?? f.slab?.poly;
  const holes: P[][] = f.slab?.holes ?? [];
  const roofs: { poly: P[]; holes?: P[][]; z?: number }[] = f.roof ?? [];
  const wallsById = new Map<string, any>(f.walls.map((w: any) => [w.id, w]));

  // ---- obstacles
  const solids: { r: Rect; name: string }[] = [];
  const doorZones: { r: Rect; name: string; id: string; seeds: P[] }[] = [];
  for (const w of f.walls) {
    const [ax, ay] = w.a, [bx, by] = w.b, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, t = (w.t ?? 6) / 2;
    // door-like openings cut the wall into solid segments
    const cuts: [number, number][] = [];
    for (const o of f.openings.filter((o: any) => o.wall === w.id)) {
      const doorLike = (o.sill ?? 0) < 1 && o.type !== 'window' && o.type !== 'ventilator';
      if (!doorLike) continue;
      cuts.push([o.at - o.width / 2, o.at + o.width / 2]);
      const cx = ax + ux * o.at, cy = ay + uy * o.at;
      const depth = o.type === 'sliding' ? 24 : 36;
      const horiz = Math.abs(ux) > Math.abs(uy);
      for (const side of [-1, 1]) {
        const off = t + depth / 2;
        const zx = cx - uy * off * side, zy = cy + ux * off * side;
        const r = horiz ? rectOf(zx, zy, o.width, depth) : rectOf(zx, zy, depth, o.width);
        const seed: P = [cx - uy * (t + 13) * side, cy + ux * (t + 13) * side];
        doorZones.push({ r, name: `${o.id}${o.tag ? ' ' + o.tag : ''}${o.name ? ' ' + o.name : ''} (${side < 0 ? 'A' : 'B'} side)`, id: o.id, seeds: [seed] });
      }
    }
    cuts.sort((a, b) => a[0] - b[0]);
    let s = 0;
    const seg = (s0: number, s1: number) => {
      if (s1 - s0 < 0.5) return;
      const x0 = ax + ux * s0, y0 = ay + uy * s0, x1 = ax + ux * s1, y1 = ay + uy * s1;
      solids.push({ r: { x0: Math.min(x0, x1) - Math.abs(uy) * t, x1: Math.max(x0, x1) + Math.abs(uy) * t, y0: Math.min(y0, y1) - Math.abs(ux) * t, y1: Math.max(y0, y1) + Math.abs(ux) * t }, name: `wall ${w.id}` });
    };
    for (const [c0, c1] of cuts) { seg(s, c0); s = c1; }
    seg(s, L);
  }
  for (const c of f.columns ?? []) solids.push({ r: rectOf(c.x, c.y, c.w, c.d), name: `column ${c.id}` });
  for (const s of f.stairs ?? []) for (const st of s.steps ?? []) if ((st.top ?? 0) < 98) solids.push({ r: bbox(st.poly), name: `stair ${s.id} step ${st.n}` });
  for (const s of f.stairs ?? []) if (!s.steps?.length && s.bbox) solids.push({ r: { x0: s.bbox[0], y0: s.bbox[1], x1: s.bbox[2], y1: s.bbox[3] }, name: `stair ${s.id}` });
  if (f.lift?.poly) solids.push({ r: bbox(f.lift.poly), name: 'lift shaft' });
  for (const r of f.railings ?? []) if (r.kind !== 'gate') solids.push({ r: { x0: Math.min(r.a[0], r.b[0]) - 1, x1: Math.max(r.a[0], r.b[0]) + 1, y0: Math.min(r.a[1], r.b[1]) - 1, y1: Math.max(r.a[1], r.b[1]) + 1 }, name: `railing` });
  for (const h of holes) solids.push({ r: bbox(h), name: 'slab hole' });
  // L-shaped terrace stair hole: use its exact polygon for point tests below, bbox would over-block
  const exactHoles = holes;

  const openSite = id === 'ground'; // the ground floor is open to the street and the setbacks
  const onFloor = (x: number, y: number) => (openSite || inPoly(x, y, plate)) && !exactHoles.some((h) => inPoly(x, y, h));

  // ---- item footprints
  interface Foot { i: number; it: any; r: Rect; walk: Rect; kind: 'floor' | 'mounted' | 'flat' | 'roof' | 'bed' }
  const feet: Foot[] = items.map((it, i) => {
    const r = rectOf(it.x, it.y, it.w, it.d, it.rot ?? 0);
    let walk = r;
    const rot = (((it.rot ?? 0) % 360) + 360) % 360;
    const grow = (front: number, sides = 0): Rect => { // extend towards the item's front (local −y)
      const g = { ...r };
      if (rot === 0) { g.y0 -= front; g.x0 -= sides; g.x1 += sides; } else if (rot === 180) { g.y1 += front; g.x0 -= sides; g.x1 += sides; }
      else if (rot === 90) { g.x1 += front; g.y0 -= sides; g.y1 += sides; } else { g.x0 -= front; g.y0 -= sides; g.y1 += sides; }
      return g;
    };
    if (it.type === 'dining') { // chairs on both long sides (+ ends)
      const alongX = (it.w >= it.d) === (rot % 180 === 0);
      const e = it.ends ? 15 : 0;
      walk = alongX ? { x0: r.x0 - e, x1: r.x1 + e, y0: r.y0 - 15, y1: r.y1 + 15 } : { x0: r.x0 - 15, x1: r.x1 + 15, y0: r.y0 - e, y1: r.y1 + e };
    }
    if (it.type === 'desk' && it.chair) walk = grow(22);
    const kind = MOUNTED.has(it.type) ? 'mounted' : (it.z ?? 0) >= 100 ? 'roof' : it.variant === 'bed' ? 'bed' : MOUNTED.has(it.type) ? 'mounted' : FLAT.has(it.type) ? 'flat' : 'floor';
    return { i, it, r, walk, kind };
  });
  const label = (ft: Foot) => `#${ft.i} ${ft.it.type}${ft.it.variant ? ':' + ft.it.variant : ''} @(${ft.it.x},${ft.it.y}) ${fmt(ft.walk)}`;

  for (const ft of feet) {
    const { it, r, walk } = ft;
    if (ft.kind === 'roof') {
      const ok = roofs.some((rf) => samples(r).every(([x, y]) => inPoly(x, y, rf.poly) && !(rf.holes ?? []).some((h) => inPoly(x, y, h))));
      if (!ok) err(id, `${label(ft)} is not fully on a roof slab`);
      continue;
    }
    // 1. on the slab
    const off = samples(walk).filter(([x, y]) => !onFloor(x, y));
    if (off.length) err(id, `${label(ft)} hangs off the slab / over a hole at ${off.slice(0, 3).map((p) => `(${p[0].toFixed(0)},${p[1].toFixed(0)})`).join(' ')}`);
    if (ft.kind === 'mounted') continue;
    // 2. walls, columns, stairs, lift, railings
    for (const s of solids) {
      if (s.name === 'slab hole') continue;
      if (!hit(walk, s.r)) continue;
      if (NICHE.has(it.type) && s.name.startsWith('wall')) continue;
      if (ft.kind === 'flat' && s.name === 'railing') continue;
      err(id, `${label(ft)} intersects ${s.name} ${fmt(s.r)}`);
    }
    if (ft.kind === 'flat') continue;
    // 3. door clearances
    for (const z of doorZones) {
      if (NICHE.has(it.type)) continue;
      if (hit(walk, z.r)) err(id, `${label(ft)} blocks door clearance of ${z.name} ${fmt(z.r)}`);
    }
    // 4. other items
    for (const o of feet) {
      if (o.i <= ft.i || (o.kind !== 'floor' && o.kind !== 'bed')) continue;
      if ((ft.kind === 'bed' && (o.it.type === 'tree' || o.it.type === 'plant')) || (o.kind === 'bed' && (it.type === 'tree' || it.type === 'plant'))) continue; // planted in the bed
      if (hit(walk, o.walk)) err(id, `${label(ft)} overlaps ${label(o)}`);
    }
    // 5. is it in a room at all? (ledge planters are expected outside)
    const inRoom = (f.rooms ?? []).some((rm: any) => inPoly(it.x, it.y, rm.poly));
    if (!inRoom && verbose) console.log(`    (note) ${label(ft)} is outside every room polygon`);
  }

  // ---- walkways: flood fill with a 22"-wide body
  const CELL = 1.5, RAD = 11;
  const pb = bbox(plate), bb = openSite ? { x0: pb.x0 - 60, y0: pb.y0 - 60, x1: pb.x1 + 60, y1: pb.y1 + 60 } : pb, nx = Math.ceil((bb.x1 - bb.x0) / CELL), ny = Math.ceil((bb.y1 - bb.y0) / CELL);
  const blocked = new Uint8Array(nx * ny);
  const obstacles: Rect[] = [...solids.filter((s) => s.name !== 'slab hole').map((s) => s.r), ...feet.filter((ft) => ft.kind === 'floor' || ft.kind === 'bed').map((ft) => ft.r)];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = bb.x0 + (i + 0.5) * CELL, y = bb.y0 + (j + 0.5) * CELL;
    if (!onFloor(x, y)) { blocked[j * nx + i] = 1; continue; }
    for (const o of obstacles) if (x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1) { blocked[j * nx + i] = 1; break; }
  }
  const R = Math.ceil(RAD / CELL);
  const free = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let ok = !blocked[j * nx + i];
    for (let dj = -R; dj <= R && ok; dj++) for (let di = -R; di <= R && ok; di++) {
      if (di * di + dj * dj > R * R) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; // the plate edge has a parapet / railing of its own
      if (blocked[jj * nx + ii] && onFloorCell(ii, jj) === false) continue; // off-slab cells do not squeeze the walker (edges are guarded separately)
      if (blocked[jj * nx + ii]) ok = false;
    }
    free[j * nx + i] = ok ? 1 : 0;
  }
  function onFloorCell(i: number, j: number) { return onFloor(bb.x0 + (i + 0.5) * CELL, bb.y0 + (j + 0.5) * CELL); }
  const cellOf = (p: P) => { const i = Math.floor((p[0] - bb.x0) / CELL), j = Math.floor((p[1] - bb.y0) / CELL); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const nearFree = (p: P) => { // nearest free cell within 9"
    let best = -1, bd = 1e9;
    const c = cellOf(p); if (c < 0) return -1;
    const ci = c % nx, cj = Math.floor(c / nx);
    for (let dj = -6; dj <= 6; dj++) for (let di = -6; di <= 6; di++) {
      const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      if (free[jj * nx + ii] && di * di + dj * dj < bd) { bd = di * di + dj * dj; best = jj * nx + ii; }
    }
    return best;
  };
  const comp = new Int32Array(nx * ny).fill(-1);
  let ncomp = 0;
  for (let s = 0; s < nx * ny; s++) {
    if (!free[s] || comp[s] >= 0) continue;
    const q = [s]; comp[s] = ncomp;
    while (q.length) {
      const c = q.pop()!; const i = c % nx, j = Math.floor(c / nx);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const n = jj * nx + ii; if (free[n] && comp[n] < 0) { comp[n] = ncomp; q.push(n); }
      }
    }
    ncomp++;
  }
  if (process.argv.includes('--map=' + id)) {
    for (let j = ny - 1; j >= 0; j -= 3) { let row = ''; for (let i = 0; i < nx; i += 2) row += blocked[j * nx + i] ? '#' : free[j * nx + i] ? '.' : ' '; console.log(row); }
  }
  for (const a of process.argv) if (a.startsWith('--probe=' + id + ':')) {
    const [x0, y0, x1, y1] = a.split(':')[1].split(',').map(Number);
    for (let y = y1; y >= y0; y -= 3) { let row = String(y).padStart(4) + ' '; for (let x = x0; x <= x1; x += 3) { const c = cellOf([x, y]); row += c < 0 ? '?' : blocked[c] ? '#' : free[c] ? String.fromCharCode(97 + (comp[c] % 26)) : ' '; } console.log(row); }
    for (const o of [...solids.map((s2) => ({ r: s2.r, name: s2.name })), ...feet.filter((f2) => f2.kind === 'floor').map((f2) => ({ r: f2.r, name: label(f2) }))]) if (hit(o.r, { x0, y0, x1, y1 })) console.log('   in view:', o.name, fmt(o.r));
  }
  const liftDoor = doorZones.find((z) => /lift/i.test(z.name) && nearFree(z.seeds[0]) >= 0);
  const home = liftDoor ? comp[nearFree(liftDoor.seeds[0])] : -1;
  let reach = 0, total = 0;
  for (const z of doorZones) {
    if (items.some((it) => NICHE.has(it.type) && hit(rectOf(it.x, it.y, it.w, it.d, it.rot ?? 0), z.r))) continue; // seater-window niche, not a doorway
    if (!onFloor(z.seeds[0][0], z.seeds[0][1])) continue; // outside face of an external opening
    if (solids.some((s) => s.name === 'lift shaft' && z.seeds[0][0] > s.r.x0 && z.seeds[0][0] < s.r.x1 && z.seeds[0][1] > s.r.y0 && z.seeds[0][1] < s.r.y1)) continue; // inside the lift car
    total++;
    const c = nearFree(z.seeds[0]);
    if (c < 0) { err(id, `no standing room at door ${z.name} near (${z.seeds[0][0].toFixed(0)},${z.seeds[0][1].toFixed(0)})`); continue; }
    if (home >= 0 && comp[c] !== home) err(id, `door ${z.name} is cut off from the lift landing (no 22" walkway)`);
    else reach++;
  }
  // every room must have reachable standing room too
  for (const rm of f.rooms ?? []) {
    if (/lift|seater|garden/i.test(rm.name)) continue;
    const rb = bbox(rm.poly);
    let ok = false;
    for (let y = rb.y0 + 6; y < rb.y1 && !ok; y += 3) for (let x = rb.x0 + 6; x < rb.x1 && !ok; x += 3) {
      if (!inPoly(x, y, rm.poly)) continue;
      const c = cellOf([x, y]); if (c >= 0 && free[c] && (home < 0 || comp[c] === home)) ok = true;
    }
    if (!ok) err(id, `room ${rm.name} has no reachable standing room`);
  }
  console.log(`  doors reachable from the lift landing: ${reach}/${total}; floor items ${feet.filter((f2) => f2.kind === 'floor').length}, mounted ${feet.filter((f2) => f2.kind === 'mounted').length}, rugs ${feet.filter((f2) => f2.kind === 'flat').length}, roof ${feet.filter((f2) => f2.kind === 'roof').length}`);
}
console.log(`\n${errors} intersections / blocked doors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
