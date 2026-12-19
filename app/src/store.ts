import { create } from 'zustand';
import type * as THREE from 'three';
import type { RoomBuild } from './geometry/build';

export type FloorMode = 'all' | 'isolate' | 'cutaway';

interface State {
  mode: 'orbit' | 'walk';
  locked: boolean; // walk input active (pointer lock, or drag-to-look fallback)
  dragLook: boolean; // pointer lock unavailable (e.g. embedded iframe) → drag to look
  floorMode: FloorMode;
  activeFloor: string;
  currentWalkFloor: string | null;
  showLabels: boolean;
  showFurniture: boolean;
  showRoof: boolean;
  showContext: boolean; // neighbourhood surroundings
  xray: boolean;
  measuring: boolean;
  measurePts: THREE.Vector3[];
  selected: RoomBuild | null;
  checksOpen: boolean;
  helpOpen: boolean;
  set: (p: Partial<State>) => void;
}

export const useStore = create<State>((set) => ({
  mode: 'orbit',
  locked: false,
  dragLook: false,
  floorMode: 'all',
  activeFloor: 'ground',
  currentWalkFloor: null,
  showLabels: true,
  showFurniture: true,
  showRoof: true,
  showContext: true,
  xray: false,
  measuring: false,
  measurePts: [],
  selected: null,
  checksOpen: false,
  helpOpen: false,
  set: (p) => set(p),
}));

/** Mutable inputs shared between DOM widgets and the render loop (no re-renders). */
export const touchInput = { x: 0, y: 0, lookDX: 0, lookDY: 0 };
export const compassRef: { el: HTMLElement | null } = { el: null };
