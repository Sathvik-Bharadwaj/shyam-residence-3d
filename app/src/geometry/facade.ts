// Exterior facade dressing that is NOT in the floor-plan data (frames/bands around windows, fluted panels,
// cladding, wall lights, compound wall …), modelled from the architect's elevation renders.
// Pure geometry — no DOM/React (this file also runs under node for scripts/walk-test.ts).
import type * as THREE from 'three';
import type { FloorData } from '../types';
import type { MatKey } from './core';

export interface FacadeLight { pos: [number, number, number]; color: string; intensity: number; dir?: [number, number, number] }

export interface FacadeBuild {
  /** Geometry per material key, grouped by the floor id whose visibility controls it (cut-away / isolate modes). */
  byFloor: Record<string, Record<MatKey, THREE.BufferGeometry>>;
  /** Simple solid proxy of anything a walker must not pass through (world metres, non-indexed), or null. */
  collision: THREE.BufferGeometry | null;
  /** Wall sconces etc. (world metres) — rendered as emissive fixtures; the lighting layer may add real lights at night. */
  lights: FacadeLight[];
}

export function buildFacade(_floors: FloorData[]): FacadeBuild {
  return { byFloor: {}, collision: null, lights: [] };
}
