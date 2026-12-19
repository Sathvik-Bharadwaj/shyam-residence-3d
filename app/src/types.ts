// Types mirroring SPEC.md (all values in INCHES, plan coords: origin SW outer corner, +x East, +y North)

export type Pt = [number, number];
export type Poly = Pt[];

export type WallKind = 'external' | 'internal' | 'parapet' | 'low';
export interface Wall {
  id: string;
  a: Pt;
  b: Pt;
  t: number;
  kind?: WallKind;
  h?: number; // height in inches above floor elevation if NOT full storey
  z?: number; // optional base offset above floor elevation (engine extension, default 0)
}

export interface Column { id?: string; x: number; y: number; w: number; d: number; h?: number }

export type OpeningType = 'window' | 'door' | 'sliding' | 'ventilator' | 'opening';
export type Swing = 'in-left' | 'in-right' | 'out-left' | 'out-right' | 'sliding';
export interface Opening {
  id: string;
  wall: string;
  type: OpeningType;
  tag?: string;
  at: number;
  width: number;
  sill?: number;
  head: number;
  swing?: Swing;
  leaves?: number; // 2 = double door (engine extension)
  name?: string; // descriptive name when there is no drawing tag (e.g. LIFT DOOR, SHUTTER, GATE)
  note?: string;
}

export type FloorFinish = 'tile' | 'wood' | 'parking' | 'stone' | 'terrace' | 'grass' | 'deck' | 'bath';
export interface Room {
  id: string;
  name: string;
  label?: string;
  labelDims?: [number, number];
  poly: Poly;
  floor?: FloorFinish | string;
}

export interface Slab { poly: Poly; holes?: Poly[] }
export interface StairStep { poly: Poly; top: number }
export interface Stair { id: string; steps: StairStep[] }
export interface Railing { a: Pt; b: Pt; h?: number; z?: number; kind?: 'gate' | string; note?: string }
export type FurnitureType =
  | 'car' | 'bed' | 'sofa' | 'tv_unit' | 'dining' | 'kitchen_counter' | 'fridge'
  | 'wc' | 'basin' | 'wardrobe' | 'desk' | 'plant' | 'tree';
export interface Furniture { type: FurnitureType | string; x: number; y: number; w: number; d: number; rot?: number; h?: number }
export interface Label { text: string; x: number; y: number }

/** Terrace roof plates (engine convention): top = height of roof-slab TOP above this floor's elevation
 *  (default = storey height), thickness default 5". */
export interface Roof { id?: string; poly: Poly; holes?: Poly[]; top?: number; z?: number; thickness?: number }

export interface Site {
  plot?: Poly;
  roads?: { poly: Poly; name?: string }[];
  setbackPolys?: Poly[];
}

export interface FloorData {
  id: string;
  name: string;
  page?: number;
  elevation: number;
  height: number;
  slabThickness?: number;
  registration?: unknown;
  walls?: Wall[];
  columns?: Column[];
  openings?: Opening[];
  rooms?: Room[];
  slab?: Slab;
  stairs?: Stair[];
  lift?: { poly: Poly } | null;
  railings?: Railing[];
  furniture?: Furniture[];
  labels?: Label[];
  roof?: Roof[];
  site?: Site;
  assumptions?: string[];
  discrepancies?: string[];
}

export interface CheckItem {
  floor?: string;
  kind?: string;
  name?: string;
  expected?: unknown;
  actual?: unknown;
  errorPct?: number;
  pass?: boolean;
  severity?: 'hard' | 'warn' | 'info' | string;
  note?: string;
}
export interface ChecksFile {
  generated?: string;
  summary?: Record<string, unknown>;
  items?: CheckItem[];
}
