// Interior layout: furniture per floor id. When a floor id is present here it REPLACES that floor's
// `furniture` array from data/<floor>.json (see data.ts). Units: inches, plan coords (origin SW corner, +x East, +y North).
//
// The kit that draws these items lives in src/geometry/furniture/* (see the header of geometry/furniture.ts for the item frame):
// an item's BACK is at local +y, so `rot` 0 → back to the North wall, 90 → West, 180 → South, 270 → East.
// The N/S/W/E helpers below place an item with its back against a wall face; `z` (in) lifts wall / roof-mounted pieces,
// `h` is a height (item height, rod height or — for ceiling pieces — the ceiling height above the floor).
// The architect's plan furniture is kept where it was drawn (sofas + TV wall + centre table in LIVING, beds, wardrobes, seater
// windows, kitchen counters / hob / sink / fridge / tall units, WC + basin positions, pooja, cars); the rest is added around it.
// Placement is verified by the placement checker (walls, doors, stairs, slab outline, item overlaps, walkways).
import type { Furniture } from './types';

type Extra = Record<string, unknown>;
type Item = Furniture & Extra;

const at = (type: string, x: number, y: number, w: number, d: number, rot = 0, extra: Extra = {}): Item => ({ type, x, y, w, d, rot, ...extra });
/** back against a wall: `along` = position along the wall, `face` = coordinate of the wall face the item backs onto */
const N = (type: string, along: number, face: number, w: number, d: number, extra: Extra = {}) => at(type, along, face - d / 2, w, d, 0, extra);
const S = (type: string, along: number, face: number, w: number, d: number, extra: Extra = {}) => at(type, along, face + d / 2, w, d, 180, extra);
const W = (type: string, along: number, face: number, w: number, d: number, extra: Extra = {}) => at(type, face + d / 2, along, w, d, 90, extra);
const E = (type: string, along: number, face: number, w: number, d: number, extra: Extra = {}) => at(type, face - d / 2, along, w, d, 270, extra);

/** Ceiling fittings of a rectangular room on the same grid the lighting rig uses for its ceiling lamps (gfx/Lamps.tsx),
 *  so every light source has a visible fitting. `fan` adds a ceiling fan at the room centre (with a light kit when the
 *  single lamp of a small room sits there too). */
function ceiling(x0: number, y0: number, x1: number, y1: number, h: number, o: { fan?: boolean; down?: boolean } = {}): Item[] {
  const w = (x1 - x0) * 0.0254, d = (y1 - y0) * 0.0254;
  const clamp = (v: number) => Math.max(1, Math.min(2, Math.round(v / 3.4)));
  const nx = clamp(w), ny = clamp(d);
  const out: Item[] = [];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (o.fan && nx * ny === 1) return [at('fan', cx, cy, 48, 48, 0, { h, light: true })];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / nx, y = y0 + ((y1 - y0) * (j + 0.5)) / ny;
    out.push(o.down ? at('downlights', x, y, 30, 30, 0, { h, grid: [2, 2] }) : at('flush_light', x, y, 15, 15, 0, { h }));
  }
  if (o.fan) out.push(at('fan', cx, cy, 48, 48, 0, { h }));
  return out;
}

// clear ceiling heights above each floor (floor-to-floor minus the 5" slab)
const C0 = 115, C1 = 127, C2 = 115, C3 = 115;

// ====================================================================================================== GROUND
const ground: Item[] = [
  // ---- PARKING [182..404]×[0..369]: both bays nose-in from the south gate, as drawn (shifted 10" west to clear the east columns)
  at('car', 324, 272, 71, 157, 180, { variant: 'suv', color: 'white' }),
  at('car', 324, 92, 68, 151, 180, { variant: 'hatch', color: 'red' }),
  at('scooter', 200, 146, 28, 72, 180, { color: 'grey' }),
  at('motorcycle', 201, 62, 30, 80, 180, { color: 'black' }),
  at('plant', 240, 361, 14, 14, 0, { variant: 'areca', h: 62, pot: 'concrete' }),
  at('plant', 187, 361, 13, 13, 0, { variant: 'snake', h: 34, pot: 'concrete' }),
  ...ceiling(182, 0, 404, 369, C0),

  // ---- SHOP 1 [24..176]×[168..312] (shutter on the west): counter + wall racks, kept generic
  E('rack', 240, 174, 96, 14, { h: 84 }),
  at('shop_counter', 128, 240, 72, 22, 270),
  N('rack', 112, 312, 96, 16, { h: 84 }),
  S('rack', 112, 168, 96, 16, { h: 84 }),
  at('stool', 150, 262, 15, 15, 0, { h: 26 }),
  ...ceiling(24, 168, 176, 312, C0),

  // ---- SHOP 2 [24..176]×[18..162] (shutters west + south)
  N('rack', 113.5, 162, 99, 16, { h: 84 }),
  E('rack', 102, 176, 86, 14, { h: 84 }),
  at('shop_counter', 122, 100, 60, 22, 270),
  ...ceiling(24, 18, 176, 162, C0),

  // ---- STORE ROOM [250..375]×[375..449]
  N('rack', 307, 449, 90, 16, { h: 78, variant: 'steel' }),
  E('rack', 412, 375, 40, 16, { h: 78, variant: 'steel' }),
  at('cartons', 304, 386, 44, 20, 0),
  ...ceiling(250, 375, 375, 449, C0),

  // ---- STAIR HALL / OPEN PAVED AREA: two big pots against the shop wall
  at('plant', 30, 327, 16, 16, 0, { variant: 'areca', h: 66, pot: 'terracotta' }),
  at('plant', 160, 327, 15, 15, 0, { variant: 'rubber', h: 52, pot: 'terracotta' }),
];

// ====================================================================================================== FIRST
const first: Item[] = [
  // ---- LIVING [72..299]×[232..369]: sofas in an L, centre table, TV wall on the west (as drawn; the second sofa is a
  //      2-seater so a 38" walkway stays open between the foyer and the dining / stair side)
  N('sofa', 130, 369, 84, 36, { seats: 3, color: 'boucle', pillows: ['furn:fabricSage', 'furn:fabricMustard', 'furn:linenBeige'] }),
  E('sofa', 299, 199.5, 62, 35, { seats: 2, color: 'boucle', pillows: ['furn:fabricRust', 'furn:linenGrey'] }),
  at('side_table', 183, 356, 20, 20, 0, { on: 'plant', species: 'monstera' }),
  at('coffee_table', 128, 302, 44, 24, 0, { variant: 'rect' }),
  at('rug', 127, 300, 84, 76, 0, { color: 'grey' }),
  W('tv_unit', 301, 72, 90, 15, { tv: 65, panel: true, panelH: 92 }),
  at('plant', 82, 243, 14, 14, 0, { variant: 'fiddle', h: 64, pot: 'white' }),
  at('plant', 78.5, 361, 10, 10, 0, { variant: 'snake', h: 36, pot: 'charcoal' }),
  at('plant', 243, 360, 14, 14, 0, { variant: 'areca', h: 68, pot: 'white' }),
  W('blind', 244.5, 72, 26, 3, { h: 86, drop: 22, variant: 'roman' }),
  N('blind', 125.5, 369, 74, 3, { h: 86, drop: 20, variant: 'roman' }),
  S('art', 100, 232, 44, 2, { z: 50, h: 26, count: 2 }),
  N('ac', 125.5, 369, 38, 9, { z: 100 }),
  at('fan', 128, 300, 52, 52, 0, { h: C1 }),
  ...ceiling(72, 232, 299, 369, C1, { down: true }),
  // dining for six beside the stair-well garden
  at('dining', 264, 289, 64, 36, 0, { chairs: 3, wood: 'walnut', color: 'beige' }),
  at('pendant', 264, 289, 44, 10, 0, { h: C1, drop: 62, count: 3, variant: 'dome' }),
  S('art', 268, 220, 20, 2, { z: 50, h: 26 }),

  // ---- FOYER [72..174]×[168..228]
  E('console', 193, 174, 38, 13, { variant: 'shoe' }),
  E('mirror', 193, 174, 26, 2, { variant: 'round', z: 46 }),
  N('planter', 93, 228, 34, 10, { h: 26, color: 'white', plants: ['snake'], count: 4, plantH: 22 }),
  at('plant', 166, 222, 13, 13, 0, { variant: 'areca', h: 60, pot: 'charcoal' }),
  at('rug', 96, 192, 30, 44, 0, { color: 'jute', variant: 'mat' }),
  S('art', 128, 168, 34, 2, { z: 52, h: 24 }),
  ...ceiling(72, 168, 174, 228, C1),

  // ---- PORTICO [6..66]×[168..375] (+ stair landing to the north)
  E('bench', 303, 66, 48, 16, { pad: true }),
  at('plant', 57, 262, 16, 16, 0, { variant: 'areca', h: 70, pot: 'terracotta' }),
  at('plant', 57, 342, 16, 16, 0, { variant: 'bougainvillea', h: 44, pot: 'terracotta', shape: 'bowl' }),
  at('plant', 17, 179, 16, 16, 0, { variant: 'rubber', h: 56, pot: 'charcoal' }),
  at('rug', 54, 192, 22, 36, 0, { color: 'jute', variant: 'mat' }),

  // ---- BEDROOM [24.5..168.5]×[18..162]: bed head to the south, wardrobe on the north wall, seater window on the west
  S('bed', 98, 18, 64, 84, { color: 'beige', bedding: 'white', throw: 'sage' }),
  S('bedside', 55, 18, 18, 16),
  S('bedside', 141, 18, 18, 16),
  N('wardrobe', 79.5, 162, 101, 24, { h: 86, loft: 124, variant: 'sliding', color: 'oak', mirror: 1 }),
  W('dresser', 37, 26.5, 30, 16),
  W('bay_seat', 90, 11.5, 72, 13, { color: 'sage' }),
  at('rug', 98, 82, 96, 56, 0, { color: 'ivory' }),
  S('art', 98, 18, 40, 2, { z: 56, h: 20, count: 2 }),
  E('ac', 60, 168.5, 36, 9, { z: 98 }),
  W('blind', 90, 11.5, 72, 3, { h: 86, drop: 14, variant: 'roman' }),
  S('blind', 156.5, 18, 26, 3, { h: 86, drop: 16, variant: 'roman' }),
  ...ceiling(24.5, 18, 168.5, 162, C1, { fan: true }),

  // ---- A.TOILET [172.5..226.5]×[18..108]: WC on the south wall, vanity in the NE corner, shower on the east wall (as drawn)
  S('wc', 201, 18, 15, 22, { variant: 'wall' }),
  E('basin', 97, 226.5, 22, 18),
  E('shower', 60, 226.5, 12, 4),
  at('glass_partition', 213, 77, 27, 2, 0, { fix: 'right', h: 80 }),
  W('towel_rail', 56, 172.5, 24, 4, { z: 44 }),
  S('geyser', 182, 18, 16, 16, { z: 80 }),
  ...ceiling(172.5, 18, 226.5, 108, C1),

  // ---- KITCHEN [233..376]×[18..162]: tall units + fridge on the west wall, sink run under the window, hob run on the east wall
  W('kitchen_tall', 49, 233, 62, 24, { h: 88, color: 'oak' }),
  W('fridge', 96, 233, 32, 28, { h: 70 }),
  S('kitchen_counter', 315.25, 18, 116.5, 25, { sink: 11.25, splash: 7, color: 'greige', top: 'furn:quartzWhite', ceil: C1 }),
  E('kitchen_counter', 96.5, 376, 107, 24, { hob: 3.5, wall: true, color: 'greige', color2: 'oak', top: 'furn:quartzWhite', ceil: C1 }),
  N('crockery', 305, 162, 70, 15, { h: 86 }),
  at('rug', 305, 56, 44, 20, 0, { color: 'jute', variant: 'mat' }),
  S('blind', 304, 18, 74, 3, { h: 68, drop: 8 }),
  ...ceiling(233, 18, 376, 162, C1, { down: true }),

  // ---- LOBBY [172.5..233]×[112..162] and the passage up to the living room
  S('console', 203, 112, 40, 10.5, { variant: 'table' }),
  S('art', 203, 112, 34, 2, { z: 50, h: 24 }),
  W('clock', 205, 178, 13, 2, { z: 70 }),
  ...ceiling(172.5, 112, 233, 162, C1),

  // ---- UTILITY [260..402]×[166..214]
  N('washer', 320, 214, 24, 23),
  N('utility_sink', 355, 214, 36, 21, { sink: 0, splash: 18, props: false, top: 'furn:granite', color: 'white', ceil: C1 }),
  at('drying_rack', 387, 190, 40, 22, 90),
  ...ceiling(260, 166, 402, 214, C1),

  // ---- POOJA [304..376]×[381..449]: mandir on the east wall so one prays facing east
  E('pooja', 415, 376, 44, 20, { h: 86 }),
  at('samai', 366, 387, 8, 8, 0, { h: 34 }),
  at('samai', 366, 443, 8, 8, 0, { h: 34 }),
  at('rug', 334, 415, 30, 42, 0, { color: 'rust' }),
  ...ceiling(304, 381, 376, 449, C1),

  // ---- PLANTER COURT [250..300]×[377..449]: planter under the window + two specimen pots, path to the pooja door kept clear
  N('planter', 275, 449, 48, 14, { h: 18, color: 'white', plants: ['fern', 'croton', 'fern', 'bush'], count: 4 }),
  at('plant', 257.5, 426, 12, 12, 0, { variant: 'areca', h: 74, pot: 'white' }),
  at('plant', 257.5, 402, 12, 12, 0, { variant: 'rubber', h: 50, pot: 'charcoal' }),

  // ---- GARDEN in the stair well [300..340]×[256..341]: pebble bed with a slender palm rising through the well
  at('planter', 320, 298.5, 85, 40, 90, { variant: 'bed', solid: true, plants: ['fern', 'snake', 'monstera', 'croton', 'fern', 'grass'], count: 6 }),
  at('tree', 321, 318, 34, 34, 0, { variant: 'palm', h: 150 }),
  at('tree', 319, 277, 30, 30, 0, { h: 92, multi: 3, clear: 0.35 }),

  // ---- planter strips on the north and east ledges (cross-hatched band on the plan); west + south ledge stays a clean canopy band
  at('planter', 120, 465, 120, 12, 0, { h: 14, plants: ['bush', 'grass', 'bougainvillea', 'croton'], count: 7 }),
  at('planter', 320, 465, 120, 12, 0, { h: 14, plants: ['grass', 'bush', 'croton', 'bougainvillea'], count: 7 }),
  at('planter', 398, 90, 140, 12, 90, { h: 14, plants: ['bougainvillea', 'bush', 'grass'], count: 8 }),
  at('planter', 398, 330, 190, 12, 90, { h: 14, plants: ['bush', 'grass', 'croton', 'bougainvillea'], count: 10 }),
];

// ====================================================================================================== SECOND
const second: Item[] = [
  // ---- BEDROOM-1 [45..174]×[220..385] (+ DRESS [107..174]×[385..449]): king bed head to the east (as drawn), wardrobe on the south wall
  E('bed', 316, 174, 78, 84, { color: 'grey', bedding: 'white', throw: 'navy' }),
  E('bedside', 266, 174, 18, 16),
  E('bedside', 366, 174, 18, 16),
  S('wardrobe', 91, 220, 90, 24, { h: 86, loft: 112, variant: 'sliding', color: 'walnut', mirror: 1 }),
  at('plant', 56, 374, 14, 14, 0, { variant: 'fiddle', h: 64, pot: 'white' }),
  at('rug', 96, 316, 60, 100, 0, { color: 'beige' }),
  E('art', 316, 174, 50, 2, { z: 54, h: 20, count: 2 }),
  N('ac', 78, 385, 38, 9, { z: 86 }),
  W('curtain', 302.5, 45, 88, 5, { h: 92, open: 0.8 }),
  ...ceiling(45, 220, 174, 385, C2, { fan: true }),
  N('wardrobe', 140.5, 449, 67, 24, { h: 86, loft: 112, variant: 'hinged', color: 'walnut' }),
  E('dresser', 403, 174, 32, 16),
  ...ceiling(107, 385, 174, 449, C2),

  // ---- A.TOILET (north-west) [7..103]×[389..449]: WC + vanity on the north wall, walk-in shower at the west end
  N('wc', 58, 449, 15, 22, { variant: 'wall' }),
  N('basin', 86, 449, 30, 18),
  N('shower', 27, 449, 12, 4),
  at('glass_partition', 38, 431, 36, 2, 90, { fix: 'right', h: 80 }),
  S('towel_rail', 44, 389, 24, 4, { z: 44 }),
  W('geyser', 398, 7, 16, 16, { z: 76 }),
  ...ceiling(7, 389, 103, 449, C2),

  // ---- BALCONY (west) [3..39]×[222..383]
  at('plant', 11, 232, 14, 14, 0, { variant: 'areca', h: 62, pot: 'terracotta' }),
  at('plant', 29, 230, 12, 12, 0, { variant: 'croton', h: 30, pot: 'white' }),
  at('plant', 10.5, 347, 13, 13, 0, { variant: 'rubber', h: 50, pot: 'charcoal' }),
  N('outdoor_chair', 25, 381, 26, 27),

  // ---- STUDY [250..375.5]×[377..449]: desk on the east wall (as drawn), books on the lift wall, reading chair at the window
  E('desk', 419, 375.5, 54, 23, { chair: true, setup: 'monitor' }),
  W('bookshelf', 415, 250, 56, 13, { h: 80 }),
  N('armchair', 300, 447, 30, 30, { color: 'rust' }),
  at('floor_lamp', 323, 441, 12, 12, 0, { h: 60 }),
  at('rug', 306, 412, 76, 52, 0, { color: 'blue' }),
  E('wall_shelf', 419, 375.5, 40, 8, { z: 56, count: 2 }),
  N('blind', 286.5, 449, 74, 3, { h: 86, drop: 20, variant: 'roman' }),
  ...ceiling(250, 377, 375.5, 449, C2, { fan: true }),

  // ---- PASSAGE [24.5..178.5]×[168..216]
  N('art', 100, 216, 66, 2, { z: 50, h: 22, count: 3 }),
  at('plant', 33, 209.5, 10, 10, 0, { variant: 'snake', h: 34, pot: 'white' }),
  ...ceiling(24.5, 168, 178.5, 216, C2),

  // ---- BEDROOM-2 [24.5..173.5]×[18..162]: bed head to the south, TV on the north wall, seater window on the west (as drawn)
  S('bed', 101, 18, 66, 84, { color: 'ivory', bedding: 'white', throw: 'rust' }),
  S('bedside', 57, 18, 18, 16),
  S('bedside', 145, 18, 18, 16),
  W('dresser', 37, 26.75, 30, 16),
  N('tv_unit', 120, 162, 80, 14, { tv: 50 }),
  W('bay_seat', 90, 11.75, 72, 12.75, { color: 'mustard' }),
  at('rug', 101, 84, 96, 56, 0, { color: 'grey' }),
  S('art', 101, 18, 44, 2, { z: 56, h: 20, count: 2 }),
  E('ac', 60, 173.5, 36, 9, { z: 86 }),
  W('blind', 90, 11.75, 72, 3, { h: 86, drop: 14, variant: 'roman' }),
  S('blind', 161.6, 18, 26, 3, { h: 86, drop: 16, variant: 'roman' }),
  ...ceiling(24.5, 18, 173.5, 162, C2, { fan: true }),

  // ---- WALK IN [177.5..273.5]×[82..162]: wardrobes on the north and east walls (as drawn)
  N('wardrobe', 228, 162, 91, 24, { h: 86, loft: 112, variant: 'hinged', color: 'white' }),
  E('wardrobe', 110, 273.5, 52, 24, { h: 86, loft: 112, variant: 'hinged', color: 'white' }),
  S('mirror', 232, 82, 20, 2, { variant: 'full', z: 8, h: 66 }),
  ...ceiling(177.5, 82, 273.5, 162, C2),

  // ---- A.TOILET (south) [177.5..273.5]×[18..78]: vanity on the west wall, WC on the south wall, glass screen, shower at the east end
  W('basin', 31, 177.5, 22, 18),
  S('wc', 216, 18, 15, 22, { variant: 'wall' }),
  at('glass_partition', 236, 35, 34, 2, 90, { fix: 'left', h: 80 }),
  E('shower', 48, 273.5, 12, 4),
  N('towel_rail', 246, 78, 24, 4, { z: 44 }),
  S('geyser', 262, 18, 16, 16, { z: 76 }),
  ...ceiling(177.5, 18, 273.5, 78, C2),

  // ---- LIVING (family lounge) [279.5..375.5]×[66..220]: 3-seater on the east wall (as drawn), TV opposite, way to the balcony kept clear
  E('sofa', 150, 373, 80, 33, { seats: 3, color: 'grey', pillows: ['furn:fabricMustard', 'furn:linenWhite', 'furn:fabricTeal'] }),
  at('side_table', 362, 203, 20, 20, 0, { on: 'lamp' }),
  at('plant', 364, 99, 14, 14, 0, { variant: 'monstera', h: 44, pot: 'white', stand: true }),
  W('tv_unit', 132, 279.5, 62, 14, { tv: 50 }),
  at('rug', 318, 148, 44, 84, 0, { color: 'beige' }),
  S('curtain', 327.6, 66, 88, 5, { h: 92, open: 0.82 }),
  E('blind', 114, 375.5, 74, 3, { h: 86, drop: 22, variant: 'roman' }),
  W('ac', 132, 279.5, 36, 9, { z: 88 }),
  ...ceiling(279.5, 66, 375.5, 220, C2, { fan: true }),

  // ---- BALCONY (south) [279.5..375.5]×[0..60]: two chairs and a small table, pots in the corners
  W('outdoor_chair', 20, 287, 26, 27),
  E('outdoor_chair', 20, 368, 26, 27),
  at('side_table', 327.5, 20, 18, 18, 0, { on: 'none', wood: 'teak' }),
  at('plant', 286, 52, 11, 11, 0, { variant: 'areca', h: 56, pot: 'terracotta' }),
  at('plant', 369.5, 52, 11, 11, 0, { variant: 'bougainvillea', h: 36, pot: 'terracotta' }),

  // ---- STAIR LOBBY
  W('console', 300, 178.5, 44, 13, { variant: 'table' }),
  W('mirror', 300, 178.5, 30, 2, { variant: 'round', z: 44 }),
  at('plant', 187, 357, 13, 13, 0, { variant: 'fiddle', h: 62, pot: 'white' }),
  at('plant', 271, 332, 14, 14, 0, { variant: 'areca', h: 66, pot: 'charcoal' }),
  ...ceiling(178.5, 168, 279.5, 369, C2),
];

// ====================================================================================================== TERRACE
const terrace: Item[] = [
  // ---- MULTIPURPOSE ROOM [24.5..173.5]×[18..162]: family den — sofa, TV wall, books, seater window
  S('sofa', 95, 18, 84, 35, { seats: 3, color: 'beige', pillows: ['furn:fabricTeal', 'furn:fabricRust', 'furn:linenWhite'] }),
  at('coffee_table', 95, 80, 34, 34, 0, { variant: 'nest' }),
  N('tv_unit', 118, 162, 80, 14, { tv: 55 }),
  E('armchair', 86, 173.5, 30, 30, { color: 'charcoal' }),
  E('bookshelf', 125, 173.5, 42, 13, { h: 80 }),
  W('bay_seat', 90, 11.75, 72, 12.75, { color: 'teal' }),
  at('rug', 95, 86, 92, 64, 0, { color: 'rust' }),
  at('plant', 163, 27, 13, 13, 0, { variant: 'areca', h: 64, pot: 'white' }),
  S('art', 95, 18, 54, 2, { z: 54, h: 22, count: 3 }),
  W('ac', 144, 24.5, 34, 9, { z: 88 }),
  W('blind', 90, 11.75, 72, 3, { h: 86, drop: 14, variant: 'roman' }),
  S('blind', 161.5, 18, 26, 3, { h: 86, drop: 16, variant: 'roman' }),
  ...ceiling(24.5, 18, 173.5, 162, C3, { fan: true }),

  // ---- STAIR HEAD ROOM: reading nook under the north window
  N('bench', 290, 449, 60, 16, { pad: true }),
  at('plant', 366, 440, 14, 14, 0, { variant: 'rubber', h: 56, pot: 'white' }),
  at('plant', 256.5, 425, 12, 12, 0, { variant: 'snake', h: 36, pot: 'charcoal' }),
  at('rug', 300, 412, 70, 40, 0, { color: 'jute' }),
  at('plant', 188, 300, 14, 14, 0, { variant: 'areca', h: 66, pot: 'terracotta' }),
  at('flush_light', 215, 290, 15, 15, 0, { h: C3 }),
  at('flush_light', 312, 413, 15, 15, 0, { h: C3 }),

  // ---- OPEN TERRACE (north-west): outdoor lounge with planters along the parapets
  N('outdoor_sofa', 70, 449, 72, 30),
  W('outdoor_chair', 396, 12, 26, 27),
  E('outdoor_chair', 396, 130, 26, 27),
  at('coffee_table', 70, 396, 36, 22, 0, { variant: 'rect', wood: 'teak', top: 'wood' }),
  at('planter', 11, 296, 120, 12, 90, { h: 20, color: 'charcoal', plants: ['areca', 'bush', 'grass', 'bougainvillea'], count: 6 }),
  N('planter', 141, 450, 56, 12, { h: 20, color: 'charcoal', plants: ['grass', 'croton', 'bush'], count: 3 }),
  at('plant', 165, 278, 14, 14, 0, { variant: 'bougainvillea', h: 46, pot: 'terracotta', shape: 'bowl' }),
  at('plant', 72, 175.5, 13, 13, 0, { variant: 'tulsi', h: 30, pot: 'terracotta' }),

  // ---- OPEN TERRACE (south-east): dining for six, planters on the east and south parapets, clothes stand by the head-room wall
  at('dining', 306, 118, 66, 36, 0, { chairs: 3, wood: 'teak', color: 'charcoal', decor: false }),
  at('planter', 371.5, 90, 110, 11, 270, { h: 20, color: 'charcoal', plants: ['bush', 'grass', 'croton', 'areca'], count: 6 }),
  S('planter', 328, 5, 80, 11, { h: 20, color: 'charcoal', plants: ['bougainvillea', 'grass', 'bush'], count: 4 }),
  at('plant', 190, 28, 15, 15, 0, { variant: 'areca', h: 68, pot: 'terracotta' }),
  at('plant', 266, 28, 13, 13, 0, { variant: 'croton', h: 36, pot: 'terracotta' }),
  N('drying_rack', 232, 212, 48, 22),

  // ---- on the head-room roof (z = roof top above the terrace floor): overhead tank over the lift core + solar water heater
  at('water_tank', 212, 414, 52, 52, 0, { z: 120, h: 54 }),
  at('solar_heater', 322, 418, 80, 64, 0, { z: 120 }),
];

export const interior: Record<string, Furniture[]> = { ground, first, second, terrace };
