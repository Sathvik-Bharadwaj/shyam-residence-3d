// Exterior facade dressing that is NOT in the floor-plan data (frames/bands around windows, fluted panels,
// cladding, wall lights, copings, rainwater pipes …), modelled from the architect's two elevation renders.
// Pure geometry — no DOM/React (this file also runs under node for scripts/walk-test.ts).
//
// Everything is positioned FROM THE DATA (walls / openings / rooms / roof polygons found by geometry, not by id),
// only what the plans do not contain is hard-coded here: member widths, projections, materials.
// All working coordinates are plan inches (x East, y North, z up); pieces are split per storey at the slab
// undersides so the cut-away / isolate floor modes hide the right parts.
import * as THREE from 'three';
import type { FloorData, Opening, Poly, Room, Wall } from '../types';
import { K, polyBBox } from '../units';
import { box, Buckets, extrudePoly, w3, WallFrame, type MatKey } from './core';

export interface FacadeLight { pos: [number, number, number]; color: string; intensity: number; dir?: [number, number, number] }

export interface FacadeBuild {
  /** Geometry per material key, grouped by the floor id whose visibility controls it (cut-away / isolate modes). */
  byFloor: Record<string, Record<MatKey, THREE.BufferGeometry>>;
  /** Simple solid proxy of anything a walker must not pass through (world metres, non-indexed), or null. */
  collision: THREE.BufferGeometry | null;
  /** Wall sconces etc. (world metres) — rendered as emissive fixtures; the lighting layer may add real lights at night. */
  lights: FacadeLight[];
  /** Triangles added by the facade (diagnostics). */
  tris?: number;
}

const EMPTY = (): FacadeBuild => ({ byFloor: {}, collision: null, lights: [], tris: 0 });

// ---- materials (registered in src/materials.facade.ts; white plaster pieces reuse the core 'wallExt')
const CHAR = 'fac:charcoal';      // charcoal-grey painted plaster frames / bands
const CHAR_MID = 'fac:charcoalMid'; // lighter grey spandrel inside the tall south frame
const WHITE = 'fac:white';        // crisp white trims (reveal lines, downlight bezels)
const PLASTER = 'wallExt';
const FLUTE = 'fac:flute';
const FLUTE_BACK = 'fac:fluteBack'; // shadow-grey board behind the battens
const FLUTE_SIDE = 'fac:fluteSide'; // shaded cheeks of the battens
const MARBLE = 'fac:marble';
const FIXTURE = 'fac:fixture';
const GLOW = 'fac:glow';
const COPING = 'fac:coping';
const PIPE = 'fac:pipe';
const STEEL = 'fac:steel';
const WARM = '#ffd7a1';           // ≈ 2800 K

interface Hole { a0: number; a1: number; z0: number; z1: number }
/** An opening as a rectangle on its wall: a = coordinate along the wall (plan x or y), lo/hi = the wall's two faces. */
interface ORect extends Hole { o: Opening; wall: Wall; vertical: boolean; lo: number; hi: number }

const uniq = (v: number[]) => [...new Set(v.map((n) => Math.round(n * 1000) / 1000))].sort((a, b) => a - b);
const isVertical = (w: Wall) => Math.abs(w.b[1] - w.a[1]) > Math.abs(w.b[0] - w.a[0]);

function wallSpan(w: Wall) {
  const v = isVertical(w);
  const c = v ? (w.a[0] + w.b[0]) / 2 : (w.a[1] + w.b[1]) / 2;
  const s0 = v ? Math.min(w.a[1], w.b[1]) : Math.min(w.a[0], w.b[0]);
  const s1 = v ? Math.max(w.a[1], w.b[1]) : Math.max(w.a[0], w.b[0]);
  return { vertical: v, lo: c - w.t / 2, hi: c + w.t / 2, s0, s1 };
}

function oRect(f: FloorData, o: Opening): ORect | null {
  const wall = f.walls?.find((w) => w.id === o.wall);
  if (!wall) return null;
  const dx = wall.b[0] - wall.a[0], dy = wall.b[1] - wall.a[1];
  const L = Math.hypot(dx, dy);
  if (L < 1) return null;
  const sp = wallSpan(wall);
  const c = sp.vertical ? wall.a[1] + (dy / L) * o.at : wall.a[0] + (dx / L) * o.at;
  return {
    o, wall, vertical: sp.vertical, lo: sp.lo, hi: sp.hi,
    a0: c - o.width / 2, a1: c + o.width / 2,
    z0: f.elevation + Math.max(0, o.sill ?? 0), z1: f.elevation + o.head,
  };
}
const rectsOn = (f: FloorData, wall: Wall) =>
  (f.openings ?? []).filter((o) => o.wall === wall.id).map((o) => oRect(f, o)).filter((r): r is ORect => !!r);

// ---------------------------------------------------------------- geometry sink (per storey)
class Sink {
  private by = new Map<string, Buckets>();
  private coll = new Buckets();
  private bands: { id: string; z0: number; z1: number }[];
  constructor(floors: FloorData[]) {
    this.bands = floors.map((f, i) => {
      const n = floors[i + 1];
      return {
        id: f.id,
        z0: i === 0 ? -Infinity : f.elevation - (f.slabThickness ?? 5),
        z1: n ? n.elevation - (n.slabThickness ?? 5) : Infinity,
      };
    });
  }
  floorAt(z: number) { return (this.bands.find((b) => z >= b.z0 && z < b.z1) ?? this.bands[this.bands.length - 1]).id; }
  put(floorId: string, mat: MatKey, g: THREE.BufferGeometry) {
    let b = this.by.get(floorId);
    if (!b) this.by.set(floorId, (b = new Buckets()));
    b.add(mat, g);
  }
  static plain(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    return box(Math.abs(x1 - x0) * K, Math.abs(z1 - z0) * K, Math.abs(y1 - y0) * K,
      new THREE.Matrix4().setPosition(w3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)));
  }
  /** Axis-aligned plan box (inches), split per storey. */
  box(mat: MatKey, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, collide = false) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    // split at the slab undersides; a sliver (< 4") left in a neighbouring storey is kept with the main piece,
    // so slab-edge members stay whole and belong to the floor whose slab they dress
    const parts = this.bands
      .map((b) => ({ id: b.id, a: Math.max(z0, b.z0), c: Math.min(z1, b.z1) }))
      .filter((p) => p.c - p.a > 1e-3);
    for (let i = 0; parts.length > 1 && i < parts.length;) {
      if (parts[i].c - parts[i].a >= 4) { i++; continue; }
      const j = i > 0 ? i - 1 : 1;
      parts[j].a = Math.min(parts[j].a, parts[i].a);
      parts[j].c = Math.max(parts[j].c, parts[i].c);
      parts.splice(i, 1);
      i = 0;
    }
    for (const p of parts) this.put(p.id, mat, Sink.plain(x0, x1, y0, y1, p.a, p.c));
    if (collide) this.coll.add('c', Sink.plain(x0, x1, y0, y1, z0, z1));
  }
  collideBox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    this.coll.add('c', Sink.plain(x0, x1, y0, y1, z0, z1));
  }
  /** Rectangular slab with rectangular holes. axis 'x': slab of constant x (thickness c0..c1), a runs along y;
   *  axis 'y': slab of constant y, a runs along x. */
  panel(mat: MatKey, axis: 'x' | 'y', c0: number, c1: number, a0: number, a1: number, z0: number, z1: number, holes: Hole[] = []) {
    const hs = holes.filter((h) => h.a1 > a0 && h.a0 < a1 && h.z1 > z0 && h.z0 < z1);
    const as = uniq([a0, a1, ...hs.flatMap((h) => [h.a0, h.a1])].filter((v) => v >= a0 && v <= a1));
    const zs = uniq([z0, z1, ...hs.flatMap((h) => [h.z0, h.z1])].filter((v) => v >= z0 && v <= z1));
    const emit = (s: number, e: number, zz0: number, zz1: number) =>
      axis === 'x' ? this.box(mat, c0, c1, s, e, zz0, zz1) : this.box(mat, s, e, c0, c1, zz0, zz1);
    for (let j = 0; j + 1 < zs.length; j++) {
      const zm = (zs[j] + zs[j + 1]) / 2;
      let run: number | null = null;
      for (let i = 0; i + 1 < as.length; i++) {
        const am = (as[i] + as[i + 1]) / 2;
        const solid = !hs.some((h) => am > h.a0 && am < h.a1 && zm > h.z0 && zm < h.z1);
        if (solid) { if (run === null) run = as[i]; }
        else if (run !== null) { emit(run, as[i], zs[j], zs[j + 1]); run = null; }
      }
      if (run !== null) emit(run, as[as.length - 1], zs[j], zs[j + 1]);
    }
  }
  /** Vertical cylinder (pipe), split per storey. */
  cyl(mat: MatKey, x: number, y: number, z0: number, z1: number, r: number, seg = 14) {
    for (const b of this.bands) {
      const a = Math.max(z0, b.z0), c = Math.min(z1, b.z1);
      if (c - a < 1e-3) continue;
      const g = new THREE.CylinderGeometry(r * K, r * K, (c - a) * K, seg, 1, false);
      g.translate(x * K, ((a + c) / 2) * K, -y * K);
      this.put(b.id, mat, g);
    }
  }
  /** White vertical battens ("fluted" cladding) on a south-facing wall face at y = face.
   *  Each batten is a white face on a shade-grey core: the deep 2½" grooves between battens get almost no sky light
   *  in reality, which a real-time renderer cannot resolve at this scale — so the groove shading is built in. */
  flutesSouth(face: number, x0: number, x1: number, z0: number, z1: number) {
    if (x1 - x0 < 8 || z1 - z0 < 4) return;
    this.box(FLUTE_BACK, x0, x1, face - 0.6, face + 0.1, z0, z1);
    const n = Math.max(2, Math.round((x1 - x0) / 5));
    const pitch = (x1 - x0) / n;
    const bw = pitch * 0.58;
    for (let i = 0; i < n; i++) {
      const c = x0 + pitch * (i + 0.5);
      this.box(FLUTE_SIDE, c - bw / 2 + 0.06, c + bw / 2 - 0.06, face - 2.9, face - 0.5, z0, z1);
      this.box(FLUTE, c - bw / 2, c + bw / 2, face - 3.15, face - 2.85, z0, z1);
    }
  }
  result(lights: FacadeLight[]): FacadeBuild {
    const byFloor: FacadeBuild['byFloor'] = {};
    let tris = 0;
    for (const [id, b] of this.by) {
      byFloor[id] = b.merge();
      for (const g of Object.values(byFloor[id])) tris += g.getAttribute('position').count / 3;
    }
    return { byFloor, collision: this.coll.merge().c ?? null, lights, tris };
  }
}

// ---------------------------------------------------------------- build
export function buildFacade(floors: FloorData[]): FacadeBuild {
  try {
    return build(floors);
  } catch (err) {
    console.warn('facade: skipped —', err);
    return EMPTY();
  }
}

function build(floors: FloorData[]): FacadeBuild {
  const byId = new Map(floors.map((f) => [f.id, f]));
  const G = byId.get('ground'), F1 = byId.get('first'), F2 = byId.get('second'), TF = byId.get('terrace');
  if (!G || !F1 || !F2 || !TF) return EMPTY(); // fixture / partial data: nothing to dress
  const s = new Sink(floors);
  const lights: FacadeLight[] = [];
  const slabT = (f: FloorData) => f.slabThickness ?? 5;
  const ceil = (_f: FloorData, next: FloorData) => next.elevation - slabT(next); // underside of the slab above
  const room = (f: FloorData, pred: (r: Room, bb: ReturnType<typeof polyBBox>) => boolean) =>
    (f.rooms ?? []).map((r) => ({ r, bb: polyBBox(r.poly) })).find(({ r, bb }) => pred(r, bb));
  const walls = (f: FloorData, pred: (w: Wall, sp: ReturnType<typeof wallSpan>) => boolean) =>
    (f.walls ?? []).filter((w) => pred(w, wallSpan(w)));

  // ---------- fixtures
  const sconceWest = (face: number, y: number, z: number) => {
    const fl = s.floorAt(z);
    s.put(fl, FIXTURE, Sink.plain(face - 0.5, face + 0.1, y - 1.7, y + 1.7, z - 2.4, z + 2.4));
    s.put(fl, FIXTURE, Sink.plain(face - 1.5, face - 0.4, y - 0.6, y + 0.6, z - 1, z + 1));
    const cx = face - 2.4, H = 3.6;
    const body = new THREE.CylinderGeometry(1.5 * K, 1.5 * K, 2 * H * K, 20);
    body.translate(cx * K, z * K, -y * K);
    s.put(fl, FIXTURE, body);
    for (const d of [1, -1]) {
      const lens = new THREE.CylinderGeometry(1.2 * K, 1.2 * K, 0.12 * K, 20);
      lens.translate(cx * K, (z + d * (H + 0.03)) * K, -y * K);
      s.put(fl, GLOW, lens);
      lights.push({ pos: w3(cx, y, z + d * (H + 1)).toArray() as [number, number, number], color: WARM, intensity: 1, dir: [0, d, 0] });
    }
  };
  const downlight = (x: number, y: number, zCeil: number, floorId?: string) => {
    const fl = floorId ?? s.floorAt(zCeil - 1);
    const trim = new THREE.CylinderGeometry(1.9 * K, 1.9 * K, 0.3 * K, 20);
    trim.translate(x * K, (zCeil - 0.1) * K, -y * K);
    s.put(fl, WHITE, trim);
    const lens = new THREE.CylinderGeometry(1.35 * K, 1.35 * K, 0.1 * K, 20);
    lens.translate(x * K, (zCeil - 0.28) * K, -y * K);
    s.put(fl, GLOW, lens);
    lights.push({ pos: w3(x, y, zCeil - 1).toArray() as [number, number, number], color: WARM, intensity: 1, dir: [0, -1, 0] });
  };

  // ---------- tower (SW stack): outline from the multipurpose-room roof polygon
  const roofs = TF.roof ?? [];
  const mpr = roofs.find((r) => polyBBox(r.poly).minX < 60);
  const core = roofs.find((r) => r !== mpr);
  if (!mpr) return EMPTY();
  const txs = uniq(mpr.poly.map((p) => p[0])), tys = uniq(mpr.poly.map((p) => p[1]));
  const hasBay = txs.length >= 3 && tys.length >= 4;
  const bayX = txs[0], TX0 = hasBay ? txs[1] : txs[0], TX1 = txs[txs.length - 1];
  const TY0 = tys[0], TY1 = tys[tys.length - 1];
  const bayY0 = hasBay ? tys[1] : TY0 + 36, bayY1 = hasBay ? tys[2] : TY1 - 36;
  const roofTop = TF.elevation + (mpr.top ?? mpr.z ?? TF.height);
  const roofT = mpr.thickness ?? 5;
  const canopyZ0 = roofTop - roofT - 2.5, canopyZ1 = roofTop + 1.5;

  // portal / portico / balcony reference dimensions
  const portico = room(F1, (r) => /PORTICO/i.test(r.name));
  const balW = room(F2, (r, bb) => /BALCONY/i.test(r.name) && bb.minX < 30);
  const balS = room(F2, (r, bb) => /BALCONY/i.test(r.name) && bb.minY < 10);
  const northFace = Math.max(...walls(F2, (w, sp) => !sp.vertical && w.kind === 'external' && sp.s0 < 60).map((w) => wallSpan(w).hi), 0) || 455;
  const PX = -4;                               // front plane of the big portal frame (4" proud of the outline)
  const py0 = portico?.bb.minY ?? TY1;
  const PY0 = py0 - 12, PY1 = northFace + 3.5; // portal outer extent along the west face
  const pierN0 = balW?.bb.maxY ?? PY1 - 75;    // south edge of the solid north pier
  const terraceParapet = walls(TF, (w, sp) => w.kind === 'parapet' && sp.vertical && sp.lo < 8)[0];
  const parapetTop = TF.elevation + (terraceParapet?.h ?? 42);
  const beamZ0 = parapetTop - 14, beamZ1 = parapetTop + 4;
  const bandZ0 = F1.elevation - slabT(F1) - 3.5, bandZ1 = F1.elevation + 0.6;
  const c1 = ceil(F1, F2), c2 = ceil(F2, TF);  // ceilings of first / second floor

  // ============================================================ WEST: tower bay-window box frames + sconces
  for (const f of [F1, F2, TF]) {
    for (const o of f.openings ?? []) {
      if (!/^BW/i.test(o.tag ?? '')) continue;
      const r = oRect(f, o);
      if (!r || !r.vertical) continue;
      const face = r.lo;
      const y0 = Math.min(bayY0, r.a0 - 6) - 3.2, y1 = Math.max(bayY1, r.a1 + 6) + 3.2;
      const z0 = r.z0 - 8, z1 = r.z1 + 8;
      s.panel(CHAR, 'x', face - 4.5, face, y0, y1, z0, z1, [r]);      // front ring, 4½" proud of the bay
      s.box(CHAR, face, TX0 + 0.3, y0, y0 + 3.2, z0, z1);            // returns back to the tower wall
      s.box(CHAR, face, TX0 + 0.3, y1 - 3.2, y1, z0, z1);
    }
    sconceWest(TX0, (TY0 + bayY0) / 2, f.elevation + 54);
  }

  // ============================================================ tower roof canopy (dark fascia, soffit downlights)
  {
    const ox0 = bayX - 14, ox1 = TX1 + 6, oy0 = TY0 - 16, oy1 = TY1 + 6;
    const outer: Poly = [[ox0, oy0], [ox1, oy0], [ox1, oy1], [ox0, oy1]];
    s.put(TF.id, CHAR, extrudePoly(outer, canopyZ0, canopyZ1, [mpr.poly]));
    const wx = (ox0 + bayX) / 2;
    for (const y of [TY0 + 8, (bayY0 + bayY1) / 2, TY1 - 8]) downlight(wx, y, canopyZ0, TF.id);
    for (const t of [0.17, 0.5, 0.83]) downlight(TX0 + (TX1 - TX0) * t, (oy0 + TY0) / 2, canopyZ0, TF.id);
  }

  // ============================================================ first-floor slab edge = charcoal canopy band (W + S)
  {
    const sb = F1.slab?.poly ? polyBBox(F1.slab.poly) : { minX: 0, minY: 0, maxX: 413, maxY: 475 };
    const wx0 = sb.minX - 2, wx1 = sb.minX + 8, sy0 = sb.minY - 3, sy1 = sb.minY + 3;
    s.box(CHAR, wx0, wx1, sy0, PY0, bandZ0, bandZ1);                 // west, up to the portal
    s.box(CHAR, wx1, sb.maxX + 1, sy0, sy1, bandZ0, bandZ1);         // south, full length
    // thin charcoal capping over the exposed ledge top (between band and walls)
    const capZ0 = F1.elevation, capZ1 = F1.elevation + 0.5;
    s.box(CHAR, wx1, TX0 + 0.3, sy1, bayY0 - 3, capZ0, capZ1);
    s.box(CHAR, wx1, TX0 + 0.3, bayY1 + 3, PY0, capZ0, capZ1);
    s.box(CHAR, TX0 + 0.3, sb.maxX + 1, sy1, TY0 + 0.3, capZ0, capZ1);
  }

  // ============================================================ WEST: portal frame around portico + balcony
  {
    // bottom member (first-floor slab edge) and top beam (terrace parapet level)
    s.box(CHAR, PX, 7, PY0, PY1, bandZ0, F1.elevation + 1);
    s.box(CHAR, PX, 8, PY0, PY1, beamZ0, beamZ1);
    // south pier: wraps the column at the tower / portico junction
    s.box(CHAR, PX, TX0 + 0.5, PY0, py0 + 0.7, F1.elevation + 1, beamZ0);

    // north pier — first floor: a real wall closing the stair landing toward the road
    s.box(CHAR, PX, 5, pierN0, PY1, F1.elevation + 1, c1, true);
    // second floor + terrace parapet: charcoal skin on the toilet wall, ventilator left open
    const pierWall = walls(F2, (w, sp) => sp.vertical && w.kind === 'external' && sp.lo < 8 && sp.s0 >= pierN0 - 6)[0];
    const pierFace = pierWall ? wallSpan(pierWall).lo : 1;
    s.panel(CHAR, 'x', PX, pierFace + 0.2, pierN0, PY1, c1, beamZ0, pierWall ? rectsOn(F2, pierWall) : []);
    // two slim white reveal lines + sconces between them (kept clear of the ventilator)
    for (const d of [10, 21]) s.box(WHITE, PX - 0.35, PX + 0.2, PY1 - d - 0.5, PY1 - d + 0.5, F1.elevation + 1, beamZ1 - 0.1);
    sconceWest(PX, PY1 - 15.5, F1.elevation + 76);
    sconceWest(PX, PY1 - 15.5, F2.elevation + 76);

    // first-floor niche: white edge beam under the slab, marble on the back wall, ceiling spots
    s.box(PLASTER, -1, 5, py0 + 0.7, pierN0, c1 - 15, c1 + 0.3);
    if (portico) {
      const bx = portico.bb.maxX;
      const back = walls(F1, (_w, sp) => sp.vertical && Math.abs(sp.lo - bx) < 1)[0];
      const ysAtBack = portico.r.poly.filter((p) => Math.abs(p[0] - bx) < 0.5).map((p) => p[1]);
      const my0 = Math.min(...ysAtBack), my1 = Math.max(...ysAtBack);
      if (back && my1 - my0 > 24) {
        s.panel(MARBLE, 'x', bx - 0.8, bx + 0.1, my0 + 0.2, my1 - 0.2, F1.elevation + 0.3, c1 - 0.1, rectsOn(F1, back));
        const sx = (portico.bb.minX + bx) / 2 + 6;
        for (let k = 0; k < 4; k++) downlight(sx, my0 + ((my1 - my0) * (k + 0.5)) / 4, c1);
      }
    }

    // second-floor balcony: inner charcoal box frame, white return at the column, marble back wall, ceiling spots
    if (balW) {
      const by0 = balW.bb.minY, by1 = balW.bb.maxY, bx1 = balW.bb.maxX;
      const col = (F2.columns ?? []).find((c) => c.x < 15 && c.y > by1 - 24 && c.y < by1 + 6);
      const colS = col ? col.y - col.d / 2 : by1;
      const IX0 = PX + 0.5, IX1 = 3.6;
      s.panel(CHAR, 'x', IX0, IX1, by0 - 8, colS, c1 - 3, TF.elevation + 3,
        [{ a0: by0 + 0.2, a1: colS - 8, z0: F2.elevation + 1, z1: c2 - 3 }]);
      if (colS < by1 - 1) s.box(PLASTER, -0.4, 3.4, colS, pierN0, c1, TF.elevation);
      const back = walls(F2, (_w, sp) => sp.vertical && Math.abs(sp.lo - bx1) < 1)[0];
      if (back) s.panel(MARBLE, 'x', bx1 - 0.8, bx1 + 0.1, by0 + 0.2, by1 - 0.2, F2.elevation + 0.3, c2 - 0.1, rectsOn(F2, back));
      const sx = (balW.bb.minX + bx1) / 2;
      for (let k = 0; k < 4; k++) downlight(sx, by0 + ((colS - 8 - by0) * (k + 0.5)) / 4, c2);
    }
  }

  // ============================================================ SOUTH: tower — fluted panel + tall window frame
  {
    const rects: ORect[] = [];
    for (const f of [F1, F2, TF]) {
      for (const w of walls(f, (w, sp) => !sp.vertical && w.kind === 'external' && Math.abs(sp.lo - TY0) < 1)) {
        for (const r of rectsOn(f, w)) if (r.o.type === 'window' && r.a1 <= TX1 + 1 && r.a0 >= TX1 - 60) rects.push(r);
      }
    }
    let fluteX1 = TX1 - 50;
    if (rects.length) {
      const M = 5;                                    // frame member width
      const inX0 = Math.min(...rects.map((r) => r.a0)) - 2;
      const inX1 = Math.max(...rects.map((r) => r.a1)) + 0.2;
      const outX0 = inX0 - M, outX1 = Math.max(TX1, inX1 + M);
      const zb = Math.min(...rects.map((r) => r.z0)) - 4, zt = Math.max(...rects.map((r) => r.z1)) + 6;
      s.panel(CHAR, 'y', TY0 - 6, TY0 + 0.1, outX0, outX1, zb - M, zt + M, [{ a0: inX0, a1: inX1, z0: zb, z1: zt }]);
      s.panel(CHAR_MID, 'y', TY0 - 0.8, TY0 + 0.1, inX0, inX1, zb, zt, rects);
      fluteX1 = outX0 - 9;
    }
    const fluteX0 = TX0 + 0.19 * (TX1 - TX0);
    s.flutesSouth(TY0, fluteX0, fluteX1, F1.elevation + 0.5, canopyZ0);

    // kitchen slot window: small charcoal box frame like the bay windows
    for (const o of F1.openings ?? []) {
      if (!/^KW/i.test(o.tag ?? '')) continue;
      const r = oRect(F1, o);
      if (r && !r.vertical) s.panel(CHAR, 'y', r.lo - 4, r.lo + 0.1, r.a0 - 5, r.a1 + 5, r.z0 - 5, r.z1 + 5, [r]);
    }
  }

  // ============================================================ SOUTH-EAST: framed balcony + fluted screen above
  if (balS) {
    const { minX: sx0, maxX: sx1, minY: sy0 } = balS.bb;
    const tW = walls(F2, (_w, sp) => sp.vertical && Math.abs(sp.hi - sx0) < 1)[0]?.t ?? 6;
    const tE = walls(F2, (_w, sp) => sp.vertical && Math.abs(sp.lo - sx1) < 1)[0]?.t ?? 6;
    const wx0 = sx0 - tW, wx1 = sx1 + tE, FY = sy0 - 3;
    const zBase = c1 - 3, zTop = TF.elevation + 96, zBeam = zTop - 8;
    // posts: skins over the two balcony side walls on the second floor, solid above the terrace floor
    s.box(CHAR, wx0 - 3, sx0, FY, sy0 + 0.1, zBase, zBeam);
    s.box(CHAR, wx0 - 3, wx0 + 0.1, sy0 + 0.1, TY0 + 0.3, zBase, c2);
    s.box(CHAR, wx0 - 3, sx0, sy0 + 0.1, sy0 + 5, c2, zBeam);
    s.box(CHAR, sx1, wx1 + 3, FY, sy0 + 0.1, zBase, zBeam);
    s.box(CHAR, wx1 - 0.1, wx1 + 3, sy0 + 0.1, TY0 + 0.3, zBase, c2);
    s.box(CHAR, sx1, wx1 + 3, sy0 + 0.1, sy0 + 5, c2, zBeam);
    s.collideBox(wx0 - 3, sx0, FY, sy0 + 5, TF.elevation, zBeam);
    s.collideBox(sx1, wx1 + 3, FY, sy0 + 5, TF.elevation, zBeam);
    // slab-edge member, lintel, top beam
    s.box(CHAR, sx0, sx1, FY, sy0 + 0.6, zBase, F2.elevation + 1);
    s.box(CHAR, sx0, sx1, FY, sy0 + 0.2, c2 - 3, TF.elevation);
    s.box(CHAR, wx0 - 3, wx1 + 3, FY, sy0 + 5, zBeam, zTop);
    // screen: plastered wall on top of the parapet, white battens toward the road
    const par = walls(TF, (w, sp) => w.kind === 'parapet' && !sp.vertical && sp.lo < sy0 + 6 && sp.s1 > sx0 + 20)[0];
    const parTop = TF.elevation + (par?.h ?? 42);
    s.box(PLASTER, sx0, sx1, sy0 + 0.1, sy0 + 3.9, parTop - 0.1, zBeam);
    s.flutesSouth(sy0, sx0, sx1, TF.elevation, zBeam);
    for (const t of [0.3, 0.7]) downlight(sx0 + (sx1 - sx0) * t, sy0 + 28, c2);
  }

  // ============================================================ GROUND: framed bay at the north end of the west face
  {
    const cw = walls(G, (w, sp) => w.kind === 'low' && sp.vertical && sp.lo < 15)[0];
    const top = F1.elevation - slabT(F1);           // underside of the first-floor slab
    const beamZ = top - 11;
    if (cw) {
      const sp = wallSpan(cw);
      const gate = rectsOn(G, cw).find((r) => /GATE/i.test(r.o.name ?? r.o.tag ?? ''));
      const X0 = -1, X1 = Math.max(9, sp.hi + 1.5);
      const yS = sp.s0 - 7.5, yN = sp.s1 + 0.5;
      s.box(CHAR, X0, X1, yS, yS + 9.5, 0, beamZ, true);                       // south leg
      s.box(CHAR, X0, X1, yS, yN, beamZ, top + 0.2);                           // head beam
      if (gate) {
        s.box(CHAR, X0, X1, gate.a1, yN, 0, beamZ, true);                      // north leg (solid pier beyond the gate)
        // white wall filling the bay up to the beam (wraps the 5' compound wall so it reads as one surface)
        const fr = new WallFrame(cw, G.elevation);
        const a = cw.a[1] < cw.b[1] ? cw.a[1] : cw.b[1];
        const u0 = yS + 9.5 - a - 0.5, u1 = gate.a0 - a;
        const flip = cw.a[1] < cw.b[1] ? 1 : -1;
        const uc = flip > 0 ? (u0 + u1) / 2 : fr.L - (u0 + u1) / 2;
        s.put(G.id, PLASTER, box((u1 - u0) * K, beamZ * K, (cw.t + 0.5) * K, fr.at(uc, 0, beamZ / 2)));
      } else s.box(CHAR, X0, X1, yN - 9.5, yN, 0, beamZ, true);
    }
    // white pier closing the parking gate at the south-east corner
    const pg = (G.railings ?? []).find((r) => r.kind === 'gate' && Math.abs(r.a[1] - r.b[1]) < 6 && Math.abs(r.a[0] - r.b[0]) > 60);
    if (pg) {
      const ex = Math.max(pg.a[0], pg.b[0]);
      s.box(PLASTER, ex - 0.3, ex + 11, -0.6, 7.2, 0, bandZ0, true);
    }
    // stone thresholds under the rolling shutters
    for (const o of G.openings ?? []) {
      if (!/SHUTTER/i.test(o.name ?? o.tag ?? '')) continue;
      const r = oRect(G, o);
      if (!r) continue;
      if (r.vertical) s.box('sillStone', r.lo - 2, r.hi + 0.5, r.a0, r.a1, G.elevation + 0.05, G.elevation + 0.6);
      else s.box('sillStone', r.a0, r.a1, r.lo - 2, r.hi + 0.5, G.elevation + 0.05, G.elevation + 0.6);
    }
  }

  // ============================================================ ROOF LEVEL + NORTH / EAST dressing
  // parapet copings (every parapet in the data; the west run under the portal beam is skipped)
  for (const f of floors) {
    for (const w of f.walls ?? []) {
      if (w.kind !== 'parapet') continue;
      const sp = wallSpan(w);
      if (sp.vertical && sp.lo < 8 && sp.s0 >= PY0 - 1 && sp.s1 <= PY1 + 1) continue;
      const fr = new WallFrame(w, f.elevation + (w.z ?? 0));
      if (fr.L < 4) continue;
      const h = w.h ?? 36;
      s.put(f.id, COPING, box((fr.L + w.t + 1) * K, 1.5 * K, (w.t + 2) * K, fr.at(fr.L / 2, 0, h + 0.75)));
    }
  }
  const eastFace = Math.max(...walls(F1, (w, sp) => sp.vertical && w.kind === 'external').map((w) => wallSpan(w).hi), 0) || 382;
  if (core) {
    // stair head-room / lift machine-room: slim projecting roof edge
    const cb = polyBBox(core.poly);
    const top = TF.elevation + (core.top ?? core.z ?? TF.height), t = core.thickness ?? 5;
    const O = 5;
    const outer: Poly = [[cb.minX - O, cb.minY - O], [cb.maxX + O, cb.minY - O], [cb.maxX + O, cb.maxY + O], [cb.minX - O, cb.maxY + O]];
    s.put(TF.id, COPING, extrudePoly(outer, top - t - 0.5, top + 1, [core.poly]));
    // skylight over the stair well: kerb, slim dark frame, glass
    for (const hole of core.holes ?? []) {
      const hb = polyBBox(hole);
      const rect = (o: number): Poly => [[hb.minX - o, hb.minY - o], [hb.maxX + o, hb.minY - o], [hb.maxX + o, hb.maxY + o], [hb.minX - o, hb.maxY + o]];
      s.put(TF.id, COPING, extrudePoly(rect(3.5), top, top + 7, [rect(0)]));
      s.put(TF.id, CHAR, extrudePoly(rect(4.2), top + 7, top + 8.2, [rect(-1.5)]));
      s.put(TF.id, 'glass', Sink.plain(hb.minX + 0.5, hb.maxX - 0.5, hb.minY + 0.5, hb.maxY - 0.5, top + 7.4, top + 7.7));
    }
    // rainwater pipes from the head-room roof: east face and north face, each beside a column
    const roofZ = top - t;
    const colE = (TF.columns ?? []).filter((c) => c.x > eastFace - 12 && c.y > cb.minY + 60).sort((a, b) => a.y - b.y)[0];
    const colN = (TF.columns ?? []).filter((c) => c.y > northFace - 12 && c.x > cb.minX - 2 && c.x < cb.minX + 40).sort((a, b) => a.x - b.x)[0];
    if (colE) rainPipe(s, eastFace + 2.6, colE.y + 4, 1, roofZ, 'x', eastFace);
    if (colN) rainPipe(s, colN.x, northFace + 2.6, 1, roofZ, 'y', northFace);
  }
  {
    // open-terrace drain: outlet through the east parapet into a down-pipe, floor grates near the outlets
    const ep = walls(TF, (w, sp) => w.kind === 'parapet' && sp.vertical && sp.hi > eastFace - 8)[0];
    const colS = (TF.columns ?? []).filter((c) => c.x > eastFace - 12 && c.y < TY1 + 10 && c.y > 60).sort((a, b) => b.y - a.y)[0];
    if (ep && colS) {
      const y = colS.y, z = TF.elevation + 4;
      rainPipe(s, eastFace + 2.6, y, 1, z + 2, 'x', eastFace);
      s.put(TF.id, PIPE, Sink.plain(eastFace - 0.5, eastFace + 2.6, y - 1.6, y + 1.6, z - 1.6, z + 1.6));
      grate(s, wallSpan(ep).lo - 7, y - colS.d / 2 - 7, TF.elevation, TF.id);
    }
    const wt = room(TF, (r, bb) => /TERRACE/i.test(r.name) && bb.minX < 30);
    if (wt) grate(s, wt.bb.minX + 7, wt.bb.maxY - 9, TF.elevation, TF.id);
  }

  return s.result(lights);
}

/** 4" uPVC down-pipe with clamps. `axis`/`face`: the wall plane it runs along (x = face for an east wall, y = face for a north wall). */
function rainPipe(s: Sink, x: number, y: number, z0: number, z1: number, axis: 'x' | 'y', face: number) {
  const R = 2;
  s.cyl(PIPE, x, y, z0, z1, R);
  for (let z = z0 + 30; z < z1 - 10; z += 54) {
    s.cyl(PIPE, x, y, z - 0.7, z + 0.7, R + 0.35);
    if (axis === 'x') s.box(PIPE, face - 0.2, x, y - 0.9, y + 0.9, z - 0.6, z + 0.6);
    else s.box(PIPE, x - 0.9, x + 0.9, face - 0.2, y, z - 0.6, z + 0.6);
  }
}

/** 6" stainless floor drain grate set in the terrace finish. */
function grate(s: Sink, x: number, y: number, z: number, floorId: string) {
  const P = Sink.plain;
  s.put(floorId, STEEL, P(x - 3.4, x + 3.4, y - 3.4, y + 3.4, z + 0.2, z + 0.45));
  s.put(floorId, FIXTURE, P(x - 2.7, x + 2.7, y - 2.7, y + 2.7, z + 0.3, z + 0.5));
  for (let i = -2; i <= 2; i++) s.put(floorId, STEEL, P(x - 2.7, x + 2.7, y + i * 1.1 - 0.22, y + i * 1.1 + 0.22, z + 0.3, z + 0.56));
}
