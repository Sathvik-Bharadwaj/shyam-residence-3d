import { checks, floors, source } from './data';
import { buildBuilding } from './geometry/build';
import { lintFloors } from './validate';

export const building = buildBuilding(floors);
export const lint = lintFloors(floors);
export { checks, floors, source };

/** Which floors are visible for the given UI state. */
export function visibleFloorIds(mode: 'all' | 'isolate' | 'cutaway', active: string): Set<string> {
  const ids = building.floors.map((f) => f.id);
  if (mode === 'all') return new Set(ids);
  if (mode === 'isolate') return new Set([active]);
  const idx = ids.indexOf(active);
  return new Set(ids.slice(0, idx + 1));
}
