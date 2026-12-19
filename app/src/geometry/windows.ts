// Windows & ventilators (frames, mullions, sashes, glazing, sills). Pure geometry — no DOM/React.
// Local wall frame: u along the wall a→b, v = left normal (see WallFrame in core.ts), z up; all inches.
//
// What is modelled (per the architect's elevation renders — teak joinery, no grilles):
//   W / BW / W1 / W2 / KW …  side-hung casement lights between fixed mullions, glass in sash rebates
//   wide lights (≥ 84" and taller than a slot)  two-track sliding sashes
//   long slots (clerestory, ≤ 30" tall)  and narrow lights (≤ 30" wide)  fixed glazing with beads
//   V (ventilators)  fixed frame with tilted frosted-glass louvre blades
//   stone sill with a small external drip projection (flush where a facade box-frame wraps the window)
import * as THREE from 'three';
import type { Opening, Wall } from '../types';
import { K } from '../units';
import { box, type Buckets, type WallFrame } from './core';

export interface WindowCtx {
  o: Opening; u0: number; u1: number; sill: number; head: number;
  wall: Wall; fr: WallFrame; structure: Buckets; glass: Buckets;
}

/** Centre of the 34'-5" × 39'-7" building outline (SPEC.md) — used to tell a wall's outside face. */
const CENTRE: [number, number] = [206.5, 237.5];

/** +1 when the wall's left normal (+v) points outdoors, −1 when it points indoors, 0 for partitions. */
export function exteriorSide(wall: Wall): 1 | -1 | 0 {
  if (wall.kind === 'internal') return 0;
  const dx = wall.b[0] - wall.a[0], dy = wall.b[1] - wall.a[1];
  const L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  const mx = (wall.a[0] + wall.b[0]) / 2 - CENTRE[0], my = (wall.a[1] + wall.b[1]) / 2 - CENTRE[1];
  const d = nx * mx + ny * my;
  return Math.abs(d) < 6 ? 0 : d > 0 ? 1 : -1;
}

/** Tags whose opening is wrapped by a projecting facade box-frame (facade.ts) → no projecting stone sill. */
const BOXED = /^(BW|KW)/;

export function lightCount(w: number, h: number): number {
  if (w <= 30) return 1;
  if (h <= 30 && w > 100) return Math.max(2, Math.round(w / 46)); // long clerestory slot
  return Math.max(1, Math.round(w / 20));
}

export function buildWindow({ o, u0, u1, sill, head, wall, fr, structure, glass }: WindowCtx) {
  const w = u1 - u0;
  const h = head - sill;
  if (w < 4 || h < 4) return;
  const uc = (u0 + u1) / 2;
  const zc = (sill + head) / 2;
  const t = wall.t;
  const side = exteriorSide(wall);
  const e = side || 1;                 // direction (in v) the joinery is biased toward
  const tag = (o.tag ?? '').toUpperCase();
  const isVent = o.type === 'ventilator';

  // ---- outer frame: 2¼" face, set 1¼" back from the outside wall face
  const FW = isVent || w <= 30 ? 1.9 : 2.25;
  const FD = Math.max(2, Math.min(4, t - 1.75));
  const fv = side === 0 ? 0 : e * (t / 2 - 1.25 - FD / 2);
  const add = (su: number, sz: number, sv: number, u: number, v: number, z: number) =>
    structure.add('frame', box(su * K, sz * K, sv * K, fr.at(u, v, z)));
  add(FW, h, FD, u0 + FW / 2, fv, zc);
  add(FW, h, FD, u1 - FW / 2, fv, zc);
  add(w - 2 * FW, FW, FD, uc, fv, head - FW / 2);
  add(w - 2 * FW, FW, FD, uc, fv, sill + FW / 2);

  const iu0 = u0 + FW, iu1 = u1 - FW, iz0 = sill + FW, iz1 = head - FW; // daylight opening of the frame
  const ih = iz1 - iz0;

  if (isVent) {
    // fixed frosted-glass louvre blades sloping down to the outside
    const n = Math.max(2, Math.round(ih / 4.2));
    const pitch = ih / n;
    const tilt = e * (38 * Math.PI) / 180;
    const bladeH = pitch / Math.cos(Math.abs(tilt)) + 0.5;
    for (let i = 0; i < n; i++) {
      const m = fr.at(uc, fv, iz0 + pitch * (i + 0.5)).multiply(new THREE.Matrix4().makeRotationX(tilt));
      glass.add('frosted', box((iu1 - iu0 + 0.5) * K, Math.min(bladeH, FD / Math.sin(Math.abs(tilt))) * K, 0.22 * K, m));
    }
  } else {
    const n = lightCount(w, h);
    const fixed = w <= 30 || h <= 30;
    const sliding = !fixed && w >= 84;
    const MW = 2;                                   // fixed mullion face
    const lw = (iu1 - iu0 - (sliding ? 0 : (n - 1) * MW)) / n;
    const SW = 1.6, SD = 1.5;                       // sash stile/rail section
    const sv = fv + e * (FD / 2 - SD / 2 - 0.45);   // sashes sit toward the outside face of the frame
    for (let i = 0; i < n; i++) {
      const a = sliding ? iu0 + i * lw : iu0 + i * (lw + MW);
      const b = a + lw;
      const c = (a + b) / 2;
      if (!sliding && i > 0) add(MW, ih, FD, a - MW / 2, fv, (iz0 + iz1) / 2);
      if (fixed) {
        // glass straight into the frame rebate, slim beads on the outside
        glass.add('glass', box((lw + 0.6) * K, (ih + 0.6) * K, 0.25 * K, fr.at(c, sv, (iz0 + iz1) / 2)));
        const B = 0.55, bv = sv + e * 0.45;
        add(B, ih, 0.6, a + B / 2, bv, (iz0 + iz1) / 2);
        add(B, ih, 0.6, b - B / 2, bv, (iz0 + iz1) / 2);
        add(lw - 2 * B, B, 0.6, c, bv, iz1 - B / 2);
        add(lw - 2 * B, B, 0.6, c, bv, iz0 + B / 2);
        continue;
      }
      // sash (casement, or sliding leaf on alternating tracks with a meeting-stile overlap)
      const g = 0.12;
      const track = sliding ? (i % 2 ? -0.85 : 0.85) * e : 0;
      const ov = sliding ? 0.8 : 0;
      const sa = a + g - (sliding && i > 0 ? ov : 0), sb = b - g + (sliding && i < n - 1 ? ov : 0);
      const sz0 = iz0 + g, sz1 = iz1 - g;
      const sc = (sa + sb) / 2, szc = (sz0 + sz1) / 2;
      const v = sv + track;
      add(SW, sz1 - sz0, SD, sa + SW / 2, v, szc);
      add(SW, sz1 - sz0, SD, sb - SW / 2, v, szc);
      add(sb - sa - 2 * SW, SW, SD, sc, v, sz1 - SW / 2);
      add(sb - sa - 2 * SW, SW, SD, sc, v, sz0 + SW / 2);
      glass.add('glass', box((sb - sa - 2 * SW + 0.7) * K, (sz1 - sz0 - 2 * SW + 0.7) * K, 0.25 * K, fr.at(sc, v, szc)));
    }
  }

  // ---- stone sill: top 0.4" above the wall top (no coplanar faces), drip projection on the outside
  if (sill > 0) {
    const boxed = BOXED.test(tag);
    const out = boxed ? -0.3 : side === 0 ? 0.5 : 1.6;   // beyond the outside wall face
    const inn = side === 0 ? 0.5 : 0.6;                  // beyond the inside wall face
    const vOut = e * (t / 2 + out), vIn = -e * (t / 2 + inn);
    structure.add('sillStone', box((w + 3.5) * K, 1.5 * K, Math.abs(vOut - vIn) * K, fr.at(uc, (vOut + vIn) / 2, sill - 0.35)));
  }
}
