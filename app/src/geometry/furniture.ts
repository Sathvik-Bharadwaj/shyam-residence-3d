// Furniture entry point. The kit itself lives in ./furniture/* (pure procedural three.js geometry, node-safe).
//
// Item frame (see ./furniture/kit.ts): sizes in INCHES in plan coords, `w` along the item's local x, `d` along local y, `rot` degrees CCW.
// Convention: the BACK of an item (sofa back, bed headboard, WC cistern, wardrobe / counter / TV wall side) is at local +y (d/2),
// so rot 0 → back to the North, 90 → back to the West, 180 → back to the South, 270 → back to the East.
// Wall-mounted pieces use `z` (inches above the floor) as mount height; ceiling pieces use `h` = ceiling height above the floor.
import type { Furniture } from '../types';
import { Kit, type CollideSink, type Item, type PartSink } from './furniture/kit';
import { seatingBuilders } from './furniture/seating';
import { tableBuilders } from './furniture/tables';
import { bedroomBuilders } from './furniture/bedroom';
import { kitchenBuilders } from './furniture/kitchen';
import { bathBuilders } from './furniture/bath';
import { plantBuilders } from './furniture/plants';
import { decorBuilders } from './furniture/decor';
import { vehicleBuilders } from './furniture/vehicles';
import { outdoorBuilders } from './furniture/outdoor';

export type { PartSink, CollideSink, Item as FurnitureItem };

const BUILDERS: Record<string, (k: Kit) => void> = {
  ...seatingBuilders, ...tableBuilders, ...bedroomBuilders, ...kitchenBuilders, ...bathBuilders,
  ...plantBuilders, ...decorBuilders, ...vehicleBuilders, ...outdoorBuilders,
};

/** every `type` string the kit understands */
export const FURNITURE_TYPES = Object.keys(BUILDERS);

/** Builds one item into material buckets (`sink`, world metres) and optional collision proxies (`collide`). Returns false for unknown types. */
export function addFurniture(item: Furniture, elevIn: number, sink: PartSink, collide?: CollideSink): boolean {
  const k = new Kit(item as Item, elevIn, sink, collide);
  const build = BUILDERS[item.type];
  if (build) { build(k); return true; }
  // unknown type: neutral cabinet-like block so the layout still reads
  const h = ((item.h ?? 30) * 0.0254);
  k.rbox('furn:lacquerGreige', 0, 0, 0, k.W, k.D, h, 0.01, 1);
  k.solid(0, 0, 0, k.W - 0.04, k.D - 0.04, h);
  return false;
}
