// Neighbourhood context (real surroundings of the plot). Pure data/geometry entry points used by the walk physics.
// World frame: metres, X = plan East, Y = up, Z = −plan North; origin = SW outer corner of the house at ground-floor FFL.
import type * as THREE from 'three';

/** Height (m) of the surrounding ground/road surface relative to the house's ground-floor finished level. */
export const SITE_GROUND_Y = -0.038;

/** Degrees to rotate plan-North clockwise to get true North (0 = plan North is true North). */
export const TRUE_NORTH_DEG = 0;

/** Solid proxies (non-indexed, world metres) of everything around the house a walker must not pass through:
 *  neighbouring buildings, compound walls, tree trunks, parked vehicles, poles … or null if none. */
export function getContextCollision(): THREE.BufferGeometry | null {
  return null;
}
