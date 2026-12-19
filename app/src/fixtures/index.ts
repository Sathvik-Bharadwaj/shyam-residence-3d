// Small development fixture that follows SPEC.md exactly (inches, SW outer corner = origin).
// A 300" x 360" box, ground + first + second + terrace, with straight stair flights.
import type { FloorData, Poly, Stair, Wall } from '../types';

const rect = (x0: number, y0: number, x1: number, y1: number): Poly => [
  [x0, y0], [x1, y0], [x1, y1], [x0, y1],
];

const outerWalls = (kind: Wall['kind'] = 'external', h?: number): Wall[] => [
  { id: 'wS', a: [3, 3], b: [297, 3], t: 6, kind, ...(h ? { h } : {}) },
  { id: 'wE', a: [297, 3], b: [297, 357], t: 6, kind, ...(h ? { h } : {}) },
  { id: 'wN', a: [297, 357], b: [3, 357], t: 6, kind, ...(h ? { h } : {}) },
  { id: 'wW', a: [3, 357], b: [3, 3], t: 6, kind, ...(h ? { h } : {}) },
];

/** Straight flight running north, n treads of 10" going, rising `rise` each. */
function flight(id: string, x0: number, x1: number, y0: number, n: number, rise: number): Stair {
  return {
    id,
    steps: Array.from({ length: n }, (_, i) => ({
      poly: rect(x0, y0 + 10 * i, x1, y0 + 10 * (i + 1)),
      top: +(rise * (i + 1)).toFixed(3),
    })),
  };
}

const outline = rect(0, 0, 300, 360);

export const fixtureGround: FloorData = {
  id: 'ground', name: 'Ground Floor', page: 1, elevation: 0, height: 120, slabThickness: 0,
  walls: [
    ...outerWalls(),
    { id: 'wI1', a: [150, 6], b: [150, 354], t: 4, kind: 'internal' },
  ],
  columns: [
    { id: 'c1', x: 4.5, y: 4.5, w: 9, d: 9 }, { id: 'c2', x: 295.5, y: 4.5, w: 9, d: 9 },
    { id: 'c3', x: 295.5, y: 355.5, w: 9, d: 9 }, { id: 'c4', x: 4.5, y: 355.5, w: 9, d: 9 },
  ],
  openings: [
    { id: 'o1', wall: 'wS', type: 'door', tag: 'MD', at: 197, width: 48, sill: 0, head: 96, swing: 'in-left' },
    { id: 'o2', wall: 'wW', type: 'opening', tag: 'PARKING', at: 177, width: 200, sill: 0, head: 96 },
    { id: 'o3', wall: 'wE', type: 'window', tag: 'W1', at: 277, width: 72, sill: 24, head: 84 },
    { id: 'o4', wall: 'wI1', type: 'door', tag: 'RD', at: 250, width: 36, sill: 0, head: 84, swing: 'in-right' },
    { id: 'o5', wall: 'wN', type: 'ventilator', tag: 'V', at: 60, width: 30, sill: 60, head: 84 },
  ],
  rooms: [
    { id: 'r1', name: 'PARKING', label: '11\'10"X29\'0"', labelDims: [142, 348], poly: rect(6, 6, 148, 354), floor: 'parking' },
    { id: 'r2', name: 'HALL', label: '11\'10"X29\'0"', labelDims: [142, 348], poly: rect(152, 6, 294, 354), floor: 'tile' },
  ],
  slab: { poly: outline },
  stairs: [flight('s1', 254, 294, 20, 19, 6)],
  railings: [{ a: [252, 20], b: [252, 210], h: 36, z: 0 }],
  furniture: [
    { type: 'car', x: 77, y: 180, w: 70, d: 170, rot: 0 },
    { type: 'sofa', x: 200, y: 320, w: 80, d: 34, rot: 0 },
    { type: 'tv_unit', x: 200, y: 240, w: 60, d: 16, rot: 180 },
    { type: 'tree', x: -30, y: 380, w: 60, d: 60 },
  ],
  labels: [{ text: 'UP', x: 274, y: 40 }],
  site: {
    plot: rect(0, 0, 300, 380),
    roads: [
      { name: 'WEST ROAD', poly: rect(-372, -400, -12, 800) },
      { name: 'SOUTH ROAD', poly: rect(-372, -372, 700, -12) },
    ],
    setbackPolys: [rect(0, 360, 300, 380)],
  },
  assumptions: ['FIXTURE DATA — not the real drawing.'],
  discrepancies: [],
};

export const fixtureFirst: FloorData = {
  id: 'first', name: 'First Floor', page: 2, elevation: 120, height: 132, slabThickness: 5,
  walls: [
    ...outerWalls(),
    { id: 'wI1', a: [150, 6], b: [150, 354], t: 4, kind: 'internal' },
    { id: 'wI2', a: [6, 180], b: [148, 180], t: 4, kind: 'internal' },
  ],
  openings: [
    { id: 'o1', wall: 'wS', type: 'window', tag: 'W1', at: 75, width: 72, sill: 24, head: 84 },
    { id: 'o2', wall: 'wN', type: 'sliding', tag: 'SD', at: 222, width: 72, sill: 0, head: 84, swing: 'sliding' },
    { id: 'o3', wall: 'wI1', type: 'door', tag: 'RD', at: 90, width: 36, sill: 0, head: 84, swing: 'out-left' },
    { id: 'o4', wall: 'wI1', type: 'door', tag: 'RD', at: 260, width: 36, sill: 0, head: 84, swing: 'in-right' },
    { id: 'o5', wall: 'wW', type: 'ventilator', tag: 'V', at: 270, width: 30, sill: 60, head: 84 },
  ],
  rooms: [
    { id: 'r1', name: 'BED ROOM 1', label: '11\'10"X14\'4"', labelDims: [142, 172], poly: rect(6, 6, 148, 178), floor: 'wood' },
    { id: 'r2', name: 'BED ROOM 2', label: '11\'10"X14\'4"', labelDims: [142, 172], poly: rect(6, 182, 148, 354), floor: 'wood' },
    { id: 'r3', name: 'LOBBY', label: '11\'10"X29\'0"', labelDims: [142, 348], poly: rect(152, 6, 294, 354), floor: 'tile' },
  ],
  slab: { poly: outline, holes: [rect(252, 14, 294, 210)] },
  stairs: [flight('s2', 200, 240, 20, 21, 132 / 22)],
  railings: [{ a: [252, 14], b: [252, 210], h: 36, z: 0 }],
  furniture: [
    { type: 'bed', x: 77, y: 100, w: 72, d: 78, rot: 0 },
    { type: 'wardrobe', x: 30, y: 168, w: 48, d: 22, rot: 0 },
    { type: 'bed', x: 77, y: 280, w: 60, d: 78, rot: 180 },
    { type: 'desk', x: 120, y: 195, w: 40, d: 20 },
  ],
  labels: [{ text: 'UP', x: 220, y: 40 }],
  assumptions: ['FIXTURE DATA — not the real drawing.'],
  discrepancies: [],
};

export const fixtureSecond: FloorData = {
  id: 'second', name: 'Second Floor', page: 3, elevation: 252, height: 120, slabThickness: 5,
  walls: [
    ...outerWalls(),
    { id: 'wI1', a: [150, 6], b: [150, 354], t: 4, kind: 'internal' },
    { id: 'wI2', a: [6, 120], b: [148, 120], t: 4, kind: 'internal' },
  ],
  openings: [
    { id: 'o1', wall: 'wS', type: 'window', tag: 'W2', at: 75, width: 48, sill: 30, head: 84 },
    { id: 'o2', wall: 'wI1', type: 'door', tag: 'TD', at: 60, width: 30, sill: 0, head: 84, swing: 'in-left' },
    { id: 'o3', wall: 'wI1', type: 'door', tag: 'RD', at: 260, width: 36, sill: 0, head: 84 },
    { id: 'o4', wall: 'wN', type: 'window', tag: 'W1', at: 75, width: 72, sill: 24, head: 84 },
  ],
  rooms: [
    { id: 'r1', name: 'TOILET', label: '11\'10"X9\'5"', labelDims: [142, 112], poly: rect(6, 6, 148, 118), floor: 'bath' },
    { id: 'r2', name: 'BED ROOM 3', label: '11\'10"X19\'8"', labelDims: [142, 232], poly: rect(6, 122, 148, 354), floor: 'wood' },
    { id: 'r3', name: 'FAMILY', label: '11\'10"X29\'0"', labelDims: [142, 348], poly: rect(152, 6, 294, 354), floor: 'tile' },
  ],
  slab: { poly: outline, holes: [rect(200, 14, 240, 230)] },
  stairs: [flight('s3', 254, 294, 20, 19, 6)],
  railings: [{ a: [242, 14], b: [242, 230], h: 36, z: 0 }],
  furniture: [
    { type: 'wc', x: 30, y: 20, w: 16, d: 26, rot: 0 },
    { type: 'basin', x: 100, y: 15, w: 20, d: 16, rot: 0 },
    { type: 'bed', x: 77, y: 250, w: 72, d: 78, rot: 90 },
    { type: 'dining', x: 200, y: 300, w: 60, d: 36 },
    { type: 'kitchen_counter', x: 280, y: 300, w: 24, d: 96 },
    { type: 'fridge', x: 280, y: 236, w: 28, d: 28 },
    { type: 'plant', x: 170, y: 340, w: 16, d: 16 },
  ],
  labels: [{ text: 'UP', x: 274, y: 40 }],
  assumptions: ['FIXTURE DATA — not the real drawing.'],
  discrepancies: ['Fixture: example discrepancy line.'],
};

export const fixtureTerrace: FloorData = {
  id: 'terrace', name: 'Terrace Floor', page: 4, elevation: 372, height: 120, slabThickness: 5,
  walls: [
    ...outerWalls('parapet', 36),
    { id: 'wC1', a: [248, 3], b: [248, 216], t: 4, kind: 'internal' },
    { id: 'wC2', a: [248, 216], b: [297, 216], t: 4, kind: 'external' },
    { id: 'wC3', a: [297, 3], b: [297, 216], t: 6, kind: 'external' },
  ],
  openings: [
    { id: 'o1', wall: 'wC1', type: 'door', tag: 'UD', at: 180, width: 30, sill: 0, head: 84, swing: 'out-right' },
  ],
  rooms: [
    { id: 'r1', name: 'OPEN TERRACE', poly: rect(6, 6, 246, 354), floor: 'terrace' },
    { id: 'r2', name: 'STAIR HEADROOM', poly: rect(250, 6, 294, 214), floor: 'stone' },
  ],
  slab: { poly: outline, holes: [rect(252, 14, 294, 210)] },
  roof: [{ poly: rect(246, 0, 300, 218), top: 120, thickness: 5 }],
  furniture: [{ type: 'plant', x: 30, y: 330, w: 20, d: 20 }],
  assumptions: ['FIXTURE DATA — not the real drawing.'],
  discrepancies: [],
};

export const fixtureFloors: FloorData[] = [fixtureGround, fixtureFirst, fixtureSecond, fixtureTerrace];
