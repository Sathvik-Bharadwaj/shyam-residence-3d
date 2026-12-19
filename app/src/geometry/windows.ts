// Windows & ventilators (frames, mullions, glazing, sills). Pure geometry — no DOM/React.
// Local wall frame: u along the wall a→b, v = left normal (see WallFrame in core.ts), z up; all inches.
import type { Opening, Wall } from '../types';
import { K } from '../units';
import { box, type Buckets, type WallFrame } from './core';

export interface WindowCtx {
  o: Opening; u0: number; u1: number; sill: number; head: number;
  wall: Wall; fr: WallFrame; structure: Buckets; glass: Buckets;
}

export function buildWindow({ o, u0, u1, sill, head, wall, fr, structure, glass }: WindowCtx) {
  const w = u1 - u0;
  const h = head - sill;
  const uc = (u0 + u1) / 2;
  const zc = (sill + head) / 2;
  const t = wall.t;
  const FW = 2; // frame face width (in)
  const depth = Math.min(t, 4);
  structure.add('frame', box(FW * K, h * K, depth * K, fr.at(u0 + FW / 2, 0, zc)));
  structure.add('frame', box(FW * K, h * K, depth * K, fr.at(u1 - FW / 2, 0, zc)));
  structure.add('frame', box(w * K, FW * K, depth * K, fr.at(uc, 0, head - FW / 2)));
  structure.add('frame', box(w * K, FW * K, depth * K, fr.at(uc, 0, sill + FW / 2)));
  if (o.type === 'window' && w > 40) {
    const n = Math.max(1, Math.round(w / 36) - 1);
    for (let i = 1; i <= n; i++)
      structure.add('frame', box(1.5 * K, (h - 2 * FW) * K, depth * K, fr.at(u0 + (w * i) / (n + 1), 0, zc)));
  }
  glass.add(o.type === 'ventilator' ? 'frosted' : 'glass',
    box((w - 2 * FW) * K, (h - 2 * FW) * K, 0.4 * K, fr.at(uc, 0, zc)));
  // window sill stone
  if (o.type === 'window' && sill > 0) structure.add('sillStone', box((w + 4) * K, 1 * K, (t + 2) * K, fr.at(uc, 0, sill - 0.5)));
}
