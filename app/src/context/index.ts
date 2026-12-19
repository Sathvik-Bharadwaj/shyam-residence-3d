// Neighbourhood context (real surroundings of the plot). Pure data/geometry entry points used by the walk physics.
// World frame: metres, X = plan East, Y = up, Z = −plan North; origin = SW outer corner of the house at ground-floor FFL.
//
// The plot is the SW corner plot of the block between "3rd Main Road, Saraswathi Nagara" (west) and "3rd Cross Road"
// (south), Saraswathi Nagar, Vijayanagar, Bengaluru (OpenStreetMap names). Model origin ≙ 12.971917° N, 77.529394° E.
import * as THREE from 'three';
import { ctx, nearBuildings, HOUSE } from './data';
import { GeoWriter, rgb } from './writer';
import { vehicleBoxes } from './vehicles';

/** Height (m) of the surrounding ground/road surface relative to the house's ground-floor finished level. */
export const SITE_GROUND_Y = -0.038;

/**
 * Degrees to rotate plan-North clockwise to get true North (0 = plan North is true North).
 * The street grid here runs N 11.5° E, i.e. the drawing's North arrow points to true bearing 011.5°, so true North lies
 * 11.5° counter-clockwise of plan North → −11.5.
 */
export const TRUE_NORTH_DEG = -11.5;

/** Geographic position of the model origin (SW outer corner of the house) and bearing of the plan's +Y axis. */
export const SITE_GEO = { lat: ctx.meta.origin.lat, lng: ctx.meta.origin.lng, planNorthBearingDeg: ctx.meta.planNorthBearingDeg };

export const CONTEXT_ATTRIBUTION = 'Surroundings: © OpenStreetMap contributors · Overture Maps Foundation';

/** Walker may not go further than this from the house (collision proxies exist only inside). */
export const CONTEXT_WALK_RADIUS = 120;

let _col: THREE.BufferGeometry | null | undefined;
/** Solid proxies (non-indexed, world metres) of everything around the house a walker must not pass through:
 *  neighbouring buildings, tree trunks, poles and parked vehicles within ~120 m … or null if none. */
export function getContextCollision(): THREE.BufferGeometry | null {
  if (_col !== undefined) return _col;
  const w = new GeoWriter(SITE_GROUND_Y);
  const c = rgb('#888888');
  for (const b of nearBuildings()) {
    if (b.dist > CONTEXT_WALK_RADIUS + 15) continue;
    w.prism(b.p, -0.5, b.H + b.par, c, c);
  }
  for (const t of ctx.trees) {
    if (Math.hypot(t[0] - HOUSE.cx, t[1] - HOUSE.cy) > CONTEXT_WALK_RADIUS) continue;
    const r = t[2] === 1 ? 0.5 : t[2] === 3 ? 0.14 : 0.24;
    w.box(t[0], t[1], -0.5, r * 2, r * 2, 2.6, 0.6, c, 31);
  }
  for (const ch of ctx.poles) for (let i = 0; i + 1 < ch.length; i += 2) w.box(ch[i], ch[i + 1], -0.5, 0.34, 0.34, 3.2, 0, c, 31);
  for (const v of vehicleBoxes()) w.box(v.x, v.y, -0.5, v.l, v.w, v.h + 0.5, v.ang, c, 31);
  // outer fence: a ring of wall panels at the walk radius so nobody strolls off the detailed area
  const N = 48, R = CONTEXT_WALK_RADIUS;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    w.wall(HOUSE.cx + Math.cos(a1) * R, HOUSE.cy + Math.sin(a1) * R, HOUSE.cx + Math.cos(a0) * R, HOUSE.cy + Math.sin(a0) * R, -0.5, 4, c);
  }
  const g = w.build();
  if (g) { g.deleteAttribute('uv'); g.deleteAttribute('color'); }
  _col = g;
  return _col;
}

/** Flat walkable ground (streets, footpaths, yards) around the house at SITE_GROUND_Y: one non-indexed quad. */
export function getContextWalkable(): THREE.BufferGeometry {
  const w = new GeoWriter(SITE_GROUND_Y);
  const R = CONTEXT_WALK_RADIUS + 10;
  w.quad(HOUSE.cx - R, HOUSE.cy - R, 0, HOUSE.cx + R, HOUSE.cy - R, 0, HOUSE.cx + R, HOUSE.cy + R, 0, HOUSE.cx - R, HOUSE.cy + R, 0, rgb('#888888'));
  const g = w.build()!;
  g.deleteAttribute('uv'); g.deleteAttribute('color');
  return g;
}
