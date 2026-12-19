// Geometry + motion of the operable parts: hinged door leaves, sliding glass panels, lift landing doors,
// rolling shutters, slatted gates and the lift cabin. Pure (no DOM / React) — also runs under node.
// All builder inputs are in INCHES (plan units); outputs are in metres.
import * as THREE from 'three';
import { K } from '../../units';
import { Buckets, type WallFrame } from '../../geometry/core';
import { makeDynBox, type DynBox } from '../walkPhysics';
import { lbox, lcyl } from './geom';
import type { LocalBox, OperableDef, OpPart, PartPose } from './ops';

const DEG = Math.PI / 180;
const _p = new THREE.Vector3();

/** World position of a wall-local point (u along the wall, v = left normal, z up; inches). */
function wallPoint(fr: WallFrame, u: number, v: number, z: number) {
  _p.setFromMatrixPosition(fr.at(u, v, z));
  return { x: _p.x, y: _p.y, z: _p.z };
}

function merged(fill: (b: Buckets) => void) {
  const b = new Buckets();
  fill(b);
  return b.merge();
}

const fixedZone = (fr: WallFrame, u: number, v: number, z0: number, z1: number, halfU: number, halfV: number): DynBox => {
  const p = wallPoint(fr, u, v, 0);
  const d = makeDynBox();
  d.cx = p.x; d.cz = p.z; d.hx = halfU * K; d.hz = halfV * K; d.c = Math.cos(fr.theta); d.s = Math.sin(fr.theta);
  d.y0 = p.y + z0 * K; d.y1 = p.y + z1 * K; d.on = true;
  return d;
};

// ------------------------------------------------------------------------------------------------ hinged leaves
function leverSet(b: Buckets, x: number, y: number, t: number) {
  for (const s of [-1, 1]) {
    const z = s * (t / 2);
    b.add('metal', lcyl(1.05, 0.35, x, y, z + s * 0.17, 'z', 16));        // rose
    b.add('metal', lcyl(0.42, 1.5, x, y, z + s * 0.9, 'z', 10));          // neck
    b.add('metal', lbox(4.6, 0.7, 0.55, x - 2.0, y, z + s * 1.55));       // lever
    b.add('metal', lcyl(0.55, 0.25, x, y - 3.6, z + s * 0.12, 'z', 12));  // key escutcheon
  }
}

function leafGeometry(lw: number, lh: number, main: boolean) {
  const T = main ? 1.9 : 1.6;
  return merged((b) => {
    const mat = main ? 'doorMain' : 'door';
    b.add(mat, lbox(lw, lh, T, lw / 2, lh / 2, 0));
    if (main) {
      // solid teak main door: vertical boards with fine reveals, a long pull bar and a lock
      const n = 5, gap = 0.22, margin = 2.2;
      const bw = (lw - 2 * margin - (n - 1) * gap) / n;
      for (const s of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const cx = margin + bw / 2 + i * (bw + gap);
          b.add(mat, lbox(bw, lh - 2 * margin, 0.3, cx, lh / 2, s * (T / 2 + 0.15)));
        }
        const hx = lw - 4.2;
        b.add('metalDark', lcyl(0.6, 30, hx, 44, s * (T / 2 + 1.9), 'y', 12));
        for (const hy of [32, 56]) b.add('metalDark', lcyl(0.36, 1.6, hx, hy, s * (T / 2 + 1.1), 'z', 8));
        b.add('metalDark', lbox(1.8, 4.2, 0.3, hx, 24, s * (T / 2 + 0.45)));
      }
    } else {
      leverSet(b, lw - 2.8, 40, T);
    }
    // butt hinges (knuckles on the hinge edge)
    for (const hy of [9, lh / 2, lh - 9]) b.add('metal', lcyl(0.32, 3.6, -0.15, hy, 0, 'y', 8));
  });
}

export interface SwingSpec {
  id: string; floorId: string; label: string; fr: WallFrame;
  u0: number; u1: number; sill: number; head: number; t: number;
  /** +1: swings towards +v (left of a→b), −1: towards −v */ side: number;
  hinge: 'left' | 'right'; leaves: number; main: boolean; frameW: number;
}

/** Hinged door (one or two leaves). The leaf sits flush with the wall face it swings towards. */
export function swingDoor(sp: SwingSpec): OperableDef {
  const { fr, u0, u1, sill, head, t, side, frameW: FW } = sp;
  const clear = u1 - u0 - 2 * FW;
  const lh = head - sill - FW - 0.6;
  const A = 88 * DEG;
  const vh = side * Math.max(0, t / 2 - 1.0);
  const parts: OpPart[] = [];
  const leaf = (hingeU: number, dirU: number, lw: number) => {
    const p = wallPoint(fr, hingeU, vh, sill + 0.35);
    const base = fr.theta + (dirU < 0 ? Math.PI : 0);
    const sgn = side * dirU;
    parts.push({
      geoms: leafGeometry(lw, lh, sp.main),
      box: { cx: (lw / 2) * K, cy: (lh / 2) * K, cz: 0, hx: (lw / 2) * K, hy: (lh / 2) * K, hz: 1.1 * K },
      pose: (e, dir, out) => { out.x = p.x; out.y = p.y; out.z = p.z; out.ry = base + dir * sgn * A * e; out.visible = true; },
    });
  };
  if (sp.leaves >= 2) {
    const lw = clear / 2 - 0.35;
    leaf(u0 + FW + 0.2, 1, lw);
    leaf(u1 - FW - 0.2, -1, lw);
  } else if (sp.hinge === 'left') leaf(u0 + FW + 0.25, 1, clear - 0.6);
  else leaf(u1 - FW - 0.25, -1, clear - 0.6);

  const c = wallPoint(fr, (u0 + u1) / 2, 0, (sill + head) / 2);
  const th = fr.theta;
  // +v (left normal) of the wall in world XZ is (−sin θ, −cos θ)
  const nx = -Math.sin(th) * side, nz = -Math.cos(th) * side;
  return {
    id: sp.id, floorId: sp.floorId, kind: 'door', label: sp.label, parts, zones: [], duration: sp.main ? 1.15 : 0.95,
    flip: { px: c.x, pz: c.z, nx, nz, reach: (clear / (sp.leaves >= 2 ? 2 : 1)) * K, half: ((u1 - u0) / 2) * K },
    centre: [c.x, c.y, c.z],
  };
}

// ------------------------------------------------------------------------------------------------ sliding glass door
function glassPanel(pw: number, ph: number) {
  return merged((b) => {
    const s = 1.6;
    b.add('frame', lbox(s, ph, 1.3, -pw / 2 + s / 2, ph / 2, 0));
    b.add('frame', lbox(s, ph, 1.3, pw / 2 - s / 2, ph / 2, 0));
    b.add('frame', lbox(pw, s, 1.3, 0, s / 2, 0));
    b.add('frame', lbox(pw, s, 1.3, 0, ph - s / 2, 0));
    b.add('glass', lbox(pw - 2 * s, ph - 2 * s, 0.3, 0, ph / 2, 0));
  });
}

export interface FixedPanel { geoms: Record<string, THREE.BufferGeometry>; matrix: THREE.Matrix4; pw: number; ph: number }

/** Two-panel aluminium sliding door: one fixed panel (returned as static geometry) and one that slides over it. */
export function slidingDoor(sp: {
  id: string; floorId: string; fr: WallFrame; u0: number; u1: number; sill: number; head: number; frameW: number;
}): { op: OperableDef; fixed: FixedPanel } {
  const { fr, u0, u1, sill, head, frameW: FW } = sp;
  const pw = (u1 - u0 - 2 * FW) / 2 + 1.2;
  const ph = head - sill - 2 * FW;
  const uFixed = u0 + FW + pw / 2, uSlide = u1 - FW - pw / 2;
  const vFixed = -0.85, vSlide = 0.85;
  const travel = uSlide - uFixed - 1.5;
  const p0 = wallPoint(fr, uSlide, vSlide, sill + FW);
  const p1 = wallPoint(fr, uSlide - travel, vSlide, sill + FW);
  const geoms = merged((b) => {
    for (const [k, gg] of Object.entries(glassPanel(pw, ph))) b.add(k, gg);
    for (const s of [-1, 1]) b.add('metal', lbox(0.5, 9, 0.9, -pw / 2 + 0.8, 40, s * 1.0)); // pull handle
  });
  const c = wallPoint(fr, (u0 + u1) / 2, 0, (sill + head) / 2);
  const op: OperableDef = {
    id: sp.id, floorId: sp.floorId, kind: 'sliding', label: 'sliding door', zones: [], duration: 1.1, flip: null,
    parts: [{
      geoms,
      box: { cx: 0, cy: (ph / 2) * K, cz: 0, hx: (pw / 2) * K, hy: (ph / 2) * K, hz: 1.0 * K },
      pose: (e, _d, out) => { out.x = p0.x + (p1.x - p0.x) * e; out.y = p0.y; out.z = p0.z + (p1.z - p0.z) * e; out.ry = fr.theta; out.visible = true; },
    }],
    centre: [c.x, c.y, c.z],
  };
  return { op, fixed: { geoms: glassPanel(pw, ph), matrix: fr.at(uFixed, vFixed, sill + FW), pw, ph } };
}

// ------------------------------------------------------------------------------------------------ lift landing door
export function liftLandingDoor(sp: {
  id: string; floorId: string; fr: WallFrame; u0: number; u1: number; sill: number; head: number; t: number;
  /** +1 if the landing (not the shaft) is on the +v side of the wall */ landingSide: number; liftFloor: number;
}): OperableDef {
  const { fr, u0, u1, sill, head, t, landingSide } = sp;
  const w = u1 - u0, h = head - sill;
  const pw = w / 2;
  const v = landingSide * Math.max(0, t / 2 - 2.6);
  const panel = () => merged((b) => {
    b.add('liftDoor', lbox(pw, h, 1.2, 0, h / 2, 0));
    b.add('liftDoor', lbox(pw - 5, h - 10, 0.15, 0, h / 2, landingSide * -0.65)); // pressed panel (three z = −v)
  });
  const mk = (uc: number, dirU: number): OpPart => {
    const p0 = wallPoint(fr, uc, v, sill);
    const p1 = wallPoint(fr, uc + dirU * (pw - 0.4), v, sill);
    return {
      geoms: panel(),
      box: { cx: 0, cy: (h / 2) * K, cz: 0, hx: (pw / 2) * K, hy: (h / 2) * K, hz: 1.5 * K },
      pose: (e, _d, out) => { out.x = p0.x + (p1.x - p0.x) * e; out.y = p0.y; out.z = p0.z + (p1.z - p0.z) * e; out.ry = fr.theta; out.visible = true; },
    };
  };
  const c = wallPoint(fr, (u0 + u1) / 2, 0, (sill + head) / 2);
  // call-button plate on the landing side, beside the door
  const zones = [fixedZone(fr, u1 + 7, landingSide * (t / 2 + 0.3), 38, 52, 3.2, 1.2)];
  return {
    id: sp.id, floorId: sp.floorId, kind: 'lift', label: 'lift', duration: 1.5, flip: null, liftFloor: sp.liftFloor,
    parts: [mk(u0 + pw / 2, -1), mk(u1 - pw / 2, 1)], zones, centre: [c.x, c.y, c.z],
  };
}

// ------------------------------------------------------------------------------------------------ rolling shutter
export const SHUTTER_BAND = 8;     // inches per band (four interlocking slats)
export const SHUTTER_HOUSING = 10; // height of the roller housing under the lintel

/** Galvanised rolling shutter: bands of slats that travel up into the housing; each band carries its own collider. */
export function rollingShutter(sp: {
  id: string; floorId: string; fr: WallFrame; u0: number; u1: number; sill: number; head: number; guideW: number;
}): OperableDef {
  const { fr, u0, u1, sill, head, guideW } = sp;
  const w = u1 - u0 - 2 * guideW + 1.5;
  const top = head - SHUTTER_HOUSING + 2;      // the curtain disappears behind the housing fascia here
  const H = top - sill;
  const RAIL = 2.6;
  const n = 1 + Math.ceil((H - RAIL) / SHUTTER_BAND);
  const travel = H - 3;                        // the bottom rail stays just visible when open
  const uc = (u0 + u1) / 2;
  const band = merged((b) => {
    for (let i = 0; i < 4; i++) {
      const y = i * 2;
      b.add('op:shutter', lbox(w, 1.62, 0.85, 0, y + 0.81, 0));
      b.add('op:shutter', lbox(w, 0.42, 0.4, 0, y + 1.81, 0));
    }
  });
  const rail = merged((b) => {
    b.add('op:shutter', lbox(w, RAIL, 1.5, 0, RAIL / 2, 0));
    b.add('metalDark', lbox(w, 0.5, 1.7, 0, 0.25, 0));
    for (const s of [-1, 1]) for (const f of [-1, 1]) b.add('metal', lbox(6, 0.9, 0.9, s * (w * 0.3), 1.6, f * 1.1)); // lifting handles
  });
  const parts: OpPart[] = [];
  for (let i = 0; i < n; i++) {
    const z0 = sill + (i === 0 ? 0 : RAIL + (i - 1) * SHUTTER_BAND);
    const hBand = i === 0 ? RAIL : SHUTTER_BAND;
    const p = wallPoint(fr, uc, 0, z0);
    parts.push({
      geoms: i === 0 ? rail : band,
      box: { cx: 0, cy: (hBand / 2) * K, cz: 0, hx: (w / 2) * K, hy: (hBand / 2) * K, hz: 1.4 * K },
      pose: (e, _d, out) => {
        const lift = travel * e;
        out.x = p.x; out.z = p.z; out.y = p.y + lift * K; out.ry = fr.theta;
        out.visible = z0 + lift < top - 0.3;
      },
    });
  }
  const c = wallPoint(fr, uc, 0, (sill + head) / 2);
  // operate it from the side guides (the curtain itself is out of reach when rolled up)
  const zones = [
    fixedZone(fr, u0 + guideW / 2, 0, sill + 20, sill + 75, guideW / 2 + 3, 4),
    fixedZone(fr, u1 - guideW / 2, 0, sill + 20, sill + 75, guideW / 2 + 3, 4),
  ];
  return { id: sp.id, floorId: sp.floorId, kind: 'shutter', label: 'shutter', parts, zones, duration: 2.4, flip: null, centre: [c.x, c.y, c.z] };
}

// ------------------------------------------------------------------------------------------------ slatted gates
function gatePanel(w: number, h: number) {
  return merged((b) => {
    const fw = 2, ft = 1.6;
    b.add('frame', lbox(fw, h, ft, fw / 2, h / 2, 0));
    b.add('frame', lbox(fw, h, ft, w - fw / 2, h / 2, 0));
    b.add('frame', lbox(w - 2 * fw, fw, ft, w / 2, fw / 2 + 1, 0));
    b.add('frame', lbox(w - 2 * fw, fw, ft, w / 2, h - fw / 2, 0));
    b.add('frame', lbox(w - 2 * fw, 1.2, 1.0, w / 2, h * 0.5, -0.2));
    const inner = w - 2 * fw;
    const n = Math.max(3, Math.round(inner / 3.6));
    const pitch = inner / n;
    for (let i = 0; i < n; i++) b.add('door', lbox(1.7, h - 2 * fw - 1.4, 1.15, fw + pitch * (i + 0.5), h / 2 + 0.5, 0.25));
  });
}

/** Single-leaf hinged gate of vertical teak slats in a steel frame (pedestrian gate). */
export function swingGate(sp: {
  id: string; floorId: string; a: [number, number]; b: [number, number]; elev: number; h: number; swingLeft: boolean; hingeAtB: boolean;
}): OperableDef {
  const dx = sp.b[0] - sp.a[0], dy = sp.b[1] - sp.a[1];
  const L = Math.hypot(dx, dy);
  const th = Math.atan2(dy, dx);
  const hinge = sp.hingeAtB ? sp.b : sp.a;
  const base = sp.hingeAtB ? th + Math.PI : th;
  const lw = L - 1.2;
  const side = sp.swingLeft ? 1 : -1;
  const sgn = side * (sp.hingeAtB ? -1 : 1);
  const A = 92 * DEG;
  const H = sp.h - 1.5;
  const px = hinge[0] * K, pz = -hinge[1] * K, py = (sp.elev + 1.5) * K;
  const geoms = merged((b) => {
    for (const [k, g] of Object.entries(gatePanel(lw, H))) { g.translate(0.6 * K, 0, 0); b.add(k, g); }
    for (const s of [-1, 1]) b.add('metalDark', lbox(1.2, 14, 1.4, lw - 2.2, 42, s * 1.6)); // pull handle
  });
  const cx = ((sp.a[0] + sp.b[0]) / 2) * K, cz = (-(sp.a[1] + sp.b[1]) / 2) * K;
  return {
    id: sp.id, floorId: sp.floorId, kind: 'gate', label: 'gate', zones: [], duration: 1.4,
    parts: [{
      geoms,
      box: { cx: (lw / 2 + 0.6) * K, cy: (H / 2) * K, cz: 0, hx: (lw / 2) * K, hy: (H / 2) * K, hz: 1.2 * K },
      pose: (e, dir, out) => { out.x = px; out.y = py; out.z = pz; out.ry = base + dir * sgn * A * e; out.visible = true; },
    }],
    flip: { px: cx, pz: cz, nx: -Math.sin(th) * side, nz: -Math.cos(th) * side, reach: lw * K, half: (L / 2) * K },
    centre: [cx, (sp.elev + sp.h / 2) * K, cz],
  };
}

/** Wide vehicle gate: 2 + 2 hinged panels that fold back against the two posts (sliding-folding gate). */
export function foldingGate(sp: {
  id: string; floorId: string; a: [number, number]; b: [number, number]; elev: number; h: number; foldLeft: boolean;
}): OperableDef {
  const dx = sp.b[0] - sp.a[0], dy = sp.b[1] - sp.a[1];
  const L = Math.hypot(dx, dy);
  const th = Math.atan2(dy, dx);
  const pw = L / 4 - 0.3;
  const A = 87 * DEG;
  const H = sp.h - 1.5;
  const py = (sp.elev + 1.5) * K;
  const s0 = sp.foldLeft ? 1 : -1;
  const parts: OpPart[] = [];
  const pair = (hinge: [number, number], base: number, sgn: number) => {
    const hx = hinge[0] * K, hz = -hinge[1] * K;
    const box: LocalBox = { cx: (pw / 2) * K, cy: (H / 2) * K, cz: 0, hx: (pw / 2) * K, hy: (H / 2) * K, hz: 1.2 * K };
    // panel 1: hinged on the post
    parts.push({
      geoms: gatePanel(pw, H), box,
      pose: (e, _d, out) => { out.x = hx; out.y = py; out.z = hz; out.ry = base + sgn * A * e; out.visible = true; },
    });
    // panel 2: hinged on panel 1, its free end runs along the track
    parts.push({
      geoms: gatePanel(pw, H), box,
      pose: (e, _d, out: PartPose) => {
        const r1 = base + sgn * A * e;
        out.x = hx + Math.cos(r1) * pw * K; out.z = hz - Math.sin(r1) * pw * K; out.y = py;
        out.ry = base - sgn * A * e; out.visible = true;
      },
    });
  };
  pair(sp.a, th, s0);
  pair(sp.b, th + Math.PI, -s0);
  const cx = ((sp.a[0] + sp.b[0]) / 2) * K, cz = (-(sp.a[1] + sp.b[1]) / 2) * K;
  return {
    id: sp.id, floorId: sp.floorId, kind: 'gate', label: 'gate', parts, zones: [], duration: 2.6, flip: null,
    centre: [cx, (sp.elev + sp.h / 2) * K, cz],
  };
}

// ------------------------------------------------------------------------------------------------ lift cabin
export interface LiftFloor { id: string; name: string; short: string; y: number; doorId: string }
export interface LiftDef {
  /** cabin frame: origin = shaft centre, local +z points at the landing door */
  x: number; z: number; ry: number;
  /** shaft clear half sizes (m), along the cabin's local x / z */
  halfW: number; halfD: number;
  floors: LiftFloor[];
  cabin: Record<string, THREE.BufferGeometry>;
  door: Record<string, THREE.BufferGeometry>;
  /** closed centre offset (local x) and travel (m) of each cabin door panel, and their local z */
  doorX: number; doorTravel: number; doorZ: number;
  /** solid walls of the cabin, local (m) */
  walls: LocalBox[];
  /** clear inner half sizes and height (m) */
  inner: { hw: number; hd: number; h: number };
  /** height of the cabin floor above the landing level (m) */
  sill: number;
  light: [number, number, number];
}

export const CABIN = { W: 57, D: 66, H: 88, wall: 1.2, door: 36, doorH: 84, sill: 0.5 };

export function liftCabin(shaftW: number, shaftD: number): Pick<LiftDef, 'cabin' | 'door' | 'doorX' | 'doorTravel' | 'doorZ' | 'walls' | 'inner' | 'sill' | 'light'> {
  const W = Math.min(CABIN.W, shaftW - 3), D = Math.min(CABIN.D, shaftD - 4), H = CABIN.H, T = CABIN.wall;
  const zF = D / 2 - T / 2, zB = -D / 2 + T / 2, xS = W / 2 - T / 2;
  const ret = (W - CABIN.door) / 2;
  const top = CABIN.sill;
  const cabin = merged((b) => {
    b.add('granite', lbox(W, 3, D, 0, top - 1.5, 0));                                   // floor
    b.add('metal', lbox(CABIN.door + 2, 0.4, 3.2, 0, top + 0.05, D / 2 - 1.2));         // threshold plate
    b.add('liftDoor', lbox(W, H, T, 0, top + H / 2, zB));                               // back
    for (const s of [-1, 1]) {
      b.add('liftDoor', lbox(T, H, D, s * xS, top + H / 2, 0));                         // sides
      b.add('liftDoor', lbox(ret, H, T, s * (CABIN.door / 2 + ret / 2), top + H / 2, zF)); // front returns
      b.add('metalDark', lbox(0.5, 5, D - 2 * T, s * (xS - T / 2 - 0.25), top + 2.5, 0)); // skirting
      b.add('metal', lcyl(0.65, D - 14, s * (xS - T / 2 - 1.9), top + 36, 0, 'z', 10)); // side handrails
      for (const hz of [-D / 2 + 9, D / 2 - 9]) b.add('metal', lcyl(0.3, 1.9, s * (xS - T / 2 - 0.95), top + 36, hz, 'x', 8));
    }
    b.add('metalDark', lbox(W - 2 * T, 5, 0.5, 0, top + 2.5, zB + T / 2 + 0.25));
    b.add('liftDoor', lbox(CABIN.door, H - CABIN.doorH, T, 0, top + CABIN.doorH + (H - CABIN.doorH) / 2, zF)); // header
    b.add('liftDoor', lbox(W, T, D, 0, top + H + T / 2, 0));                            // ceiling
    b.add('op:light', lbox(W - 22, 0.5, D - 26, 0, top + H - 0.25, 0));                 // light panel
    // car operating panel on the inside of the right-hand return
    const px = CABIN.door / 2 + ret / 2, pz = zF - T / 2 - 0.2;
    b.add('metalDark', lbox(5.5, 17, 0.4, px, top + 46, pz));
    b.add('op:display', lbox(3.6, 1.8, 0.2, px, top + 52.3, pz - 0.25));
    for (let i = 0; i < 4; i++) b.add('op:button', lcyl(0.55, 0.3, px, top + 48.6 - i * 2.2, pz - 0.3, 'z', 14));
    b.add('metal', lbox(3.6, 0.9, 0.2, px, top + 39.4, pz - 0.25));
  });
  const pw = CABIN.door / 2;
  const door = merged((b) => {
    b.add('liftDoor', lbox(pw, CABIN.doorH, 1.0, 0, top + CABIN.doorH / 2, 0));
    b.add('liftDoor', lbox(pw - 5, CABIN.doorH - 10, 0.15, 0, top + CABIN.doorH / 2, -0.55));
  });
  const kx = (v: number) => v * K;
  const walls: LocalBox[] = [
    { cx: 0, cy: kx(top + H / 2), cz: kx(zB), hx: kx(W / 2), hy: kx(H / 2), hz: kx(T) },
    { cx: kx(-xS), cy: kx(top + H / 2), cz: 0, hx: kx(T), hy: kx(H / 2), hz: kx(D / 2) },
    { cx: kx(xS), cy: kx(top + H / 2), cz: 0, hx: kx(T), hy: kx(H / 2), hz: kx(D / 2) },
    { cx: kx(-(CABIN.door / 2 + ret / 2)), cy: kx(top + H / 2), cz: kx(zF), hx: kx(ret / 2), hy: kx(H / 2), hz: kx(T) },
    { cx: kx(CABIN.door / 2 + ret / 2), cy: kx(top + H / 2), cz: kx(zF), hx: kx(ret / 2), hy: kx(H / 2), hz: kx(T) },
  ];
  return {
    cabin, door, doorX: kx(pw / 2), doorTravel: kx(pw - 0.4), doorZ: kx(zF + T / 2 + 0.8),
    walls, inner: { hw: kx(W / 2 - T), hd: kx(D / 2 - T), h: kx(H) }, sill: kx(top),
    light: [0, kx(top + H - 6), 0],
  };
}
