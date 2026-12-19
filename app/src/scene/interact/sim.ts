// App-side singletons of the walk simulation (browser). The pure parts live in runtime.ts / ops.ts / lift.ts.
import { create } from 'zustand';
import { building } from '../../model';
import * as context from '../../context';
import type { Body } from '../walkPhysics';
import { createSim } from './runtime';
import type { OpState } from './ops';

const ctx = context as unknown as { getContextCollision?: () => import('three').BufferGeometry | null; SITE_GROUND_Y?: number; CONTEXT_WALK_RADIUS?: number };

export const sim = createSim(building, {
  context: () => ctx.getContextCollision?.() ?? null,
  groundY: ctx.SITE_GROUND_Y ?? 0,
});

/** how far from the house the walker may go (the surroundings only have collision proxies inside this) */
export const WALK_LIMIT = 270;

/** The walker (null in orbit mode) + what they are looking at. Mutable, read every frame. */
export const player: { body: Body | null; yaw: number; target: OpState | null } = { body: null, yaw: 0, target: null };

export interface HudState {
  /** e.g. "Open door" — null when nothing is in reach */
  prompt: string | null;
  /** secondary line under the prompt ("Step back — the door opens towards you") */
  hint: string | null;
  floorName: string;
  roomName: string;
  /** lift floor-selection panel */
  liftPanel: boolean;
  liftStatus: string | null;
  minimap: boolean;
  legend: boolean;
  headBob: boolean;
  set: (p: Partial<HudState>) => void;
}

export const useHud = create<HudState>((set) => ({
  prompt: null, hint: null, floorName: '', roomName: '', liftPanel: false, liftStatus: null,
  minimap: true, legend: true, headBob: false,
  set: (p) => set(p),
}));

/** Actions the HUD / touch buttons can trigger (filled in by WalkControls while walking). */
export const walkActions: { interact: () => void; liftGo: (k: number) => void } = { interact: () => {}, liftGo: () => {} };
