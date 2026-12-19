// Auto-quality decision, kept free of three/React so it can be tested with plain numbers (scripts/governor-test.ts).
import type { Tier } from './store';

export const ORDER: Tier[] = ['low', 'medium', 'high'];

/** When a tier gives way to the one below: `windows` consecutive 1.5 s windows under `fps`, or one window under `panic`.
 *  High yields to Medium as soon as it can't hold ~50 fps. Medium is held much longer: it is the last tier with
 *  ambient occlusion and bloom, and rooms look flat without them, so it only yields to Low when it is clearly not
 *  smooth. */
export const STEP_DOWN: Record<Tier, { fps: number; windows: number; panic: number }> = {
  high: { fps: 50, windows: 2, panic: 34 },
  medium: { fps: 38, windows: 3, panic: 20 },
  low: { fps: 0, windows: 99, panic: 0 },
};

export interface GovState { failed: Set<Tier>; good: number; bad: number }

/** Feed one measured window; returns the tier to switch to, or null to stay. A tier that failed is not retried. */
export function governorStep(a: GovState, tier: Tier, fps: number): Tier | null {
  const i = ORDER.indexOf(tier);
  const lim = STEP_DOWN[tier];
  a.bad = fps < lim.fps ? a.bad + 1 : 0;
  if (i > 0 && (a.bad >= lim.windows || fps < lim.panic)) { a.failed.add(tier); a.good = 0; a.bad = 0; return ORDER[i - 1]; }
  if (fps > 57 && i < ORDER.length - 1 && !a.failed.has(ORDER[i + 1])) { if (++a.good >= 6) { a.good = 0; return ORDER[i + 1]; } } else a.good = 0;
  return null;
}
