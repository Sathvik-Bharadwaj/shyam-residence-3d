// Interior layout: furniture per floor id. When a floor id is present here it REPLACES that floor's
// `furniture` array from data/<floor>.json (see data.ts). Units: inches, plan coords (origin SW corner, +x East, +y North).
import type { Furniture } from './types';

export const interior: Record<string, Furniture[]> = {};
