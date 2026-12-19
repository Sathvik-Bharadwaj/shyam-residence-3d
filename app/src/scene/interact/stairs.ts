// Stairs as real waist-slab stairs (treads with nosings, risers, inclined soffit, flat landing slabs) + balustrades.
// Besides the visible geometry each stair yields
//   · solid collision prisms (so a flight cannot be entered from the side or from below), and
//   · invisible RAMPS along the nosing line of every riser — the walker's feet follow these, which makes
//     climbing and descending perfectly smooth at any speed (no per-step jolts).
// Pure geometry (no DOM / React). Inputs in inches (plan coords), output in metres.
import * as THREE from 'three';
import type { Pt, Stair } from '../../types';
import { K } from '../../units';
import { box, w3, type Buckets } from '../../geometry/core';
import { hexa } from './geom';

/** Balustrade segment following a flight: base heights za / zb (inches above the floor) at a / b. */
export interface Guard { a: Pt; b: Pt; za: number; zb: number; h?: number; style?: 'glass' | 'bars' }
export type StairX = Stair & { guards?: Guard[]; going?: number };

export interface Sinks { structure: Buckets; railing: Buckets; solid: THREE.BufferGeometry[]; ramps: THREE.BufferGeometry[] }

const WAIST = 6.5;   // vertical thickness of the waist slab under the treads (in)
const PLATE = 1.25;  // stone tread thickness (in)
const NOSING = 0.9;  // tread overhang (in)

interface Rect { x0: number; y0: number; x1: number; y1: number }
/** riser line: travel direction (dx, dy), its coordinate c on the travel axis and its extent [lo, hi] across */
interface Edge { dx: number; dy: number; c: number; lo: number; hi: number }

const rectOf = (poly: Pt[]): Rect => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
};

function shared(a: Rect, b: Rect): Edge | null {
  const E = 0.3;
  const oy0 = Math.max(a.y0, b.y0), oy1 = Math.min(a.y1, b.y1);
  const ox0 = Math.max(a.x0, b.x0), ox1 = Math.min(a.x1, b.x1);
  if (Math.abs(a.x1 - b.x0) < E && oy1 - oy0 > 1) return { dx: 1, dy: 0, c: a.x1, lo: oy0, hi: oy1 };
  if (Math.abs(a.x0 - b.x1) < E && oy1 - oy0 > 1) return { dx: -1, dy: 0, c: a.x0, lo: oy0, hi: oy1 };
  if (Math.abs(a.y1 - b.y0) < E && ox1 - ox0 > 1) return { dx: 0, dy: 1, c: a.y1, lo: ox0, hi: ox1 };
  if (Math.abs(a.y0 - b.y1) < E && ox1 - ox0 > 1) return { dx: 0, dy: -1, c: a.y0, lo: ox0, hi: ox1 };
  return null;
}

/** plan point from (along the travel axis, across it) */
const pt = (e: Edge, along: number, across: number): Pt => (e.dx !== 0 ? [along, across] : [across, along]);

export function buildStair(s: StairX, elevIn: number, sinks: Sinks): string[] {
  const warnings: string[] = [];
  const n = s.steps.length;
  if (!n) return warnings;
  const R = s.steps.map((st) => rectOf(st.poly));
  const tops = s.steps.map((st) => st.top);
  const riser = n > 1 ? tops[1] - tops[0] : tops[0];
  const going = s.going ?? 10;

  // riser lines: edges[i] = line where step i is entered (i = n: where the last step is left, onto the upper floor)
  const edges: (Edge | null)[] = new Array(n + 1).fill(null);
  for (let i = 1; i < n; i++) {
    edges[i] = shared(R[i - 1], R[i]);
    if (!edges[i]) warnings.push(`stair ${s.id}: steps ${i} and ${i + 1} do not share an edge`);
  }
  const far = (r: Rect, d: Edge, exit: boolean): Edge => {
    const fwd = exit ? 1 : -1;
    if (d.dx !== 0) return { dx: d.dx, dy: 0, c: d.dx * fwd > 0 ? r.x1 : r.x0, lo: r.y0, hi: r.y1 };
    return { dx: 0, dy: d.dy, c: d.dy * fwd > 0 ? r.y1 : r.y0, lo: r.x0, hi: r.x1 };
  };
  const first = edges[1] ?? { dx: 1, dy: 0, c: R[0].x1, lo: R[0].y0, hi: R[0].y1 };
  edges[0] = far(R[0], first, false);
  const lastIn = edges[n - 1] ?? first;
  edges[n] = far(R[n - 1], n > 1 ? lastIn : first, true);

  const P = (p: Pt, z: number) => w3(p[0], p[1], elevIn + z);

  for (let i = 0; i < n; i++) {
    const r = R[i], top = tops[i];
    const ein = edges[i], eout = edges[i + 1];
    const straight = !!ein && !!eout && ein.dx === eout.dx && ein.dy === eout.dy;
    const prevTop = i > 0 ? tops[i - 1] : 0;
    const bodyTop = top - PLATE;
    if (straight && ein && eout) {
      // tread on an inclined waist slab
      const across0 = ein.dx !== 0 ? r.y0 : r.x0, across1 = ein.dx !== 0 ? r.y1 : r.x1;
      const zb0 = Math.max(0, Math.min(prevTop - WAIST, bodyTop - 0.5)), zb1 = Math.max(0, Math.min(top - WAIST, bodyTop - 0.5));
      const ring = (z0: number, z1: number) => [
        P(pt(ein, ein.c, across0), z0), P(pt(ein, eout.c, across0), z1), P(pt(ein, eout.c, across1), z1), P(pt(ein, ein.c, across1), z0),
      ];
      sinks.structure.add('slab', hexa([...ring(zb0, zb1), ...ring(bodyTop, bodyTop)]));
      sinks.solid.push(hexa([...ring(zb0, zb1), ...ring(top, top)]));
    } else {
      // landing (the flight turns here): flat slab
      const zb = Math.max(0, top - WAIST);
      const ring = (z: number) => [P([r.x0, r.y0], z), P([r.x1, r.y0], z), P([r.x1, r.y1], z), P([r.x0, r.y1], z)];
      sinks.structure.add('slab', hexa([...ring(zb), ...ring(bodyTop)]));
      sinks.solid.push(hexa([...ring(zb), ...ring(top)]));
    }
    // stone tread / landing finish with a nosing over the riser below
    let x0 = r.x0, x1 = r.x1, y0 = r.y0, y1 = r.y1;
    if (ein) {
      if (ein.dx > 0) x0 -= NOSING; else if (ein.dx < 0) x1 += NOSING; else if (ein.dy > 0) y0 -= NOSING; else y1 += NOSING;
    }
    sinks.structure.add('stair', box((x1 - x0) * K, PLATE * K, (y1 - y0) * K,
      new THREE.Matrix4().setPosition(w3((x0 + x1) / 2, (y0 + y1) / 2, elevIn + top - PLATE / 2))));
  }

  // ramps: one strip per riser, lying on the lower side, rising from the lower level to the upper one over a going
  for (let i = 0; i <= n; i++) {
    const e = edges[i];
    if (!e) continue;
    const lower = i > 0 ? tops[i - 1] : 0;
    const upper = i < n ? tops[i] : tops[n - 1] + riser;
    // length of the strip: the depth of the tread below when it is a regular tread, else one going
    let len = going;
    if (i > 0) {
      const pe = edges[i - 1];
      if (pe && pe.dx === e.dx && pe.dy === e.dy) len = Math.abs(e.c - pe.c);
    }
    const dir = e.dx !== 0 ? e.dx : e.dy;
    const back = e.c - dir * len;
    const a = P(pt(e, back, e.lo), lower), b = P(pt(e, back, e.hi), lower);
    const c = P(pt(e, e.c, e.hi), upper), d = P(pt(e, e.c, e.lo), upper);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
    ], 3));
    sinks.ramps.push(g);
    if (i === n) {
      // the plan often leaves a hairline joint between the top riser and the slab edge: lap the walking surface
      // (and the stair body) a few inches onto the upper floor so there is never a slot to catch a foot in
      const far = e.c + dir * 5;
      const p0 = P(pt(e, e.c, e.lo), upper), p1 = P(pt(e, e.c, e.hi), upper);
      const p2 = P(pt(e, far, e.hi), upper), p3 = P(pt(e, far, e.lo), upper);
      const lap = new THREE.BufferGeometry();
      lap.setAttribute('position', new THREE.Float32BufferAttribute([
        p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z,
      ], 3));
      sinks.ramps.push(lap);
    }
  }

  for (const g of s.guards ?? []) addRailing(sinks, g.a, g.b, elevIn + g.za, elevIn + g.zb, g.h ?? 36, g.style ?? 'bars');
  return warnings;
}

/** Balustrade from a to b (plan inches); base at absolute heights za / zb (inches), top = base + h.
 *  Default ('bars', per the elevation renders): slim white powder-coated steel — round handrail, slender posts and
 *  four thin horizontal bars. 'glass': dark posts with a glass infill. One thin solid prism for collision. */
export function addRailing(sinks: Pick<Sinks, 'railing' | 'solid'>, a: Pt, b: Pt, za: number, zb: number, h: number, style: 'glass' | 'bars' = 'bars') {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 0.5) return;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const zAt = (u: number) => za + ((zb - za) * u) / L;
  const at = (u: number, v: number, z: number) => w3(a[0] + ux * u + nx * v, a[1] + uy * u + ny * v, z);
  const theta = Math.atan2(dy, dx);
  const phi = Math.atan2(zb - za, L);
  const len = Math.hypot(L, zb - za);
  const along = (off: number) => new THREE.Matrix4().makeRotationY(theta).setPosition(at(0, 0, za + off))
    .multiply(new THREE.Matrix4().makeRotationZ(phi))
    .multiply(new THREE.Matrix4().setPosition((len / 2) * K, 0, 0));
  /** square bar along the slope, centred `off` inches above the base line */
  const sloped = (sy: number, sz: number, off: number) => box(len * K, sy * K, sz * K, along(off));
  /** round bar along the slope */
  const tube = (r: number, off: number, extra = 0) => {
    const g = new THREE.CylinderGeometry(r * K, r * K, (len + extra) * K, 10);
    g.rotateZ(Math.PI / 2);
    g.applyMatrix4(along(off));
    return g;
  };
  const prism = (u0: number, u1: number, lo: number, hi: number, t: number) => hexa([
    at(u0, -t / 2, zAt(u0) + lo), at(u1, -t / 2, zAt(u1) + lo), at(u1, t / 2, zAt(u1) + lo), at(u0, t / 2, zAt(u0) + lo),
    at(u0, -t / 2, zAt(u0) + hi), at(u1, -t / 2, zAt(u1) + hi), at(u1, t / 2, zAt(u1) + hi), at(u0, t / 2, zAt(u0) + hi),
  ]);
  const nPost = Math.max(1, Math.ceil(L / 40));
  const postAt = (i: number) => Math.min(L - 0.7, Math.max(0.7, (L * i) / nPost));
  if (style === 'glass') {
    for (let i = 0; i <= nPost; i++) {
      const u = postAt(i);
      sinks.railing.add('rail', box(1.5 * K, (h - 1) * K, 1.5 * K, new THREE.Matrix4().makeRotationY(theta).setPosition(at(u, 0, zAt(u) + (h - 1) / 2))));
    }
    sinks.railing.add('rail', sloped(1.6, 2.4, h - 0.8));
    sinks.railing.add('rail', sloped(1, 1, 3.2));
    sinks.railing.add('railGlass', prism(1.5, L - 1.5, 4, h - 2.2, 0.45));
  } else {
    const M = 'op:railWhite';
    for (let i = 0; i <= nPost; i++) {
      const u = postAt(i);
      const g = new THREE.CylinderGeometry(0.6 * K, 0.6 * K, (h - 0.9) * K, 10);
      g.applyMatrix4(new THREE.Matrix4().setPosition(at(u, 0, zAt(u) + (h - 0.9) / 2)));
      sinks.railing.add(M, g);
      const base = new THREE.CylinderGeometry(1.25 * K, 1.25 * K, 0.35 * K, 12);
      base.applyMatrix4(new THREE.Matrix4().setPosition(at(u, 0, zAt(u) + 0.18)));
      sinks.railing.add(M, base);
    }
    sinks.railing.add(M, tube(0.95, h - 0.95));                       // round handrail
    for (const f of [0.17, 0.36, 0.55, 0.74]) sinks.railing.add(M, tube(0.3, h * f)); // thin horizontal bars
  }
  sinks.solid.push(prism(0, L, -1, h, 2.4));
}
