// Artificial light (GFX layer): the facade's wall washers / soffit downlights (positions from building.facade.lights) and
// one or more ceiling fittings per room. They are fed to the lamp loop of the lighting patch (shaderPatch.ts), so they
// cost almost nothing and can be switched with the time of day without recompiling anything.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { building, visibleFloorIds } from '../model';
import { useStore } from '../store';
import { K, pointInPoly, polyBBox } from '../units';
import { GFX_MAX_LAMPS, gfxLampA, gfxLampB, gfxParams } from './shaderPatch';
import { useGfx, type TimeOfDay } from './store';

interface Lamp { pos: THREE.Vector3; color: THREE.Color; range: number; kind: number; floor: number; interior: boolean }

const CEILING = new THREE.Color().setRGB(1.0, 0.82, 0.62);    // ≈ 3300 K
const NO_FITTING = new Set(['terrace', 'grass', 'deck']);     // open to the sky / lit by the facade's own soffit lights

/** index of the floor a height belongs to */
const floorIndexAt = (y: number) => {
  let i = 0;
  building.floors.forEach((f, n) => { if (y >= f.elevation - 0.3) i = n; });
  return i;
};

function facadeLamps(): Lamp[] {
  const b = building.bounds;
  return building.facade.lights.map((l) => {
    const pos = new THREE.Vector3(...l.pos);
    const dy = l.dir?.[1] ?? 0;
    if (dy !== 0 && Math.abs(l.dir![0]) + Math.abs(l.dir![2]) < 0.01) {
      // a washer sits a few cm off its wall; move the light source a little further out so the beam rakes the wall evenly
      const d = [pos.x - b.min.x, b.max.x - pos.x, pos.z - b.min.z, b.max.z - pos.z];
      const i = d.indexOf(Math.min(...d));
      const n = [[-1, 0], [1, 0], [0, -1], [0, 1]][i];
      const isSoffit = dy < 0 && Math.min(...d) > 0.25;   // recessed downlight in a ceiling, not on a wall
      if (!isSoffit) pos.add(new THREE.Vector3(n[0], 0, n[1]).multiplyScalar(0.1));
    }
    return {
      pos, color: new THREE.Color(l.color).multiplyScalar(l.intensity), range: 4.2,
      kind: dy < 0 ? 1 : dy > 0 ? 2 : 0, floor: floorIndexAt(pos.y - (dy > 0 ? 0 : 0.4)), interior: false,
    };
  });
}

type Poly = [number, number][];

/** Is there real ceiling (the slab of the storey above, or a roof plate) over plan point (x, y) of floor #fi? */
function hasCeiling(fi: number, x: number, y: number): boolean {
  const f = building.floors[fi], up = building.floors[fi + 1];
  const pad = 8; // inches: keep the fitting clear of the edge of a void
  const clearOf = (holes?: Poly[]) => !(holes ?? []).some((h) => {
    const bb = polyBBox(h);
    return pointInPoly(x, y, h) || (x > bb.minX - pad && x < bb.minX + bb.w + pad && y > bb.minY - pad && y < bb.minY + bb.d + pad);
  });
  const slab = up?.data.slab as ({ poly: Poly; plate?: Poly; holes?: Poly[] } | undefined);
  if (slab) return pointInPoly(x, y, slab.plate ?? slab.poly) && clearOf(slab.holes);
  const roofs = (f.data as { roof?: { poly: Poly; holes?: Poly[] }[] }).roof ?? [];
  return roofs.some((r) => pointInPoly(x, y, r.poly) && clearOf(r.holes));
}

function ceilingLamps(): Lamp[] {
  const out: Lamp[] = [];
  building.floors.forEach((f, fi) => {
    for (const r of f.rooms) {
      // no fitting where there is no floor or no ceiling: open terraces, lift shafts, rooms over / under a slab void
      if (NO_FITTING.has(r.finish) || r.geometry === null || /lift/i.test(r.room.name)) continue;
      const poly = r.room.poly as Poly;
      const bb = polyBBox(poly);
      const w = bb.w * K, d = bb.d * K;
      if (w < 0.9 || d < 0.9) continue;
      const ok = (x: number, y: number) => pointInPoly(x, y, poly) && hasCeiling(fi, x, y);
      const nx = Math.max(1, Math.min(2, Math.round(w / 3.4))), ny = Math.max(1, Math.min(2, Math.round(d / 3.4)));
      const area = (w * d) / (nx * ny);
      const before = out.length;
      const add = (x: number, y: number) => out.push({
        pos: new THREE.Vector3(x * K, f.top - 0.06, -y * K), color: CEILING.clone().multiplyScalar(Math.min(1.5, 0.55 + area / 9)),
        range: 6, kind: 4, floor: fi, interior: true,
      });
      for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) {
        const x = bb.minX + (bb.w * (ix + 0.5)) / nx, y = bb.minY + (bb.d * (iy + 0.5)) / ny;
        if (ok(x, y)) add(x, y);
      }
      if (out.length > before) continue;
      // L-shaped rooms / rooms partly under a stair well: the valid point of a coarse grid nearest to the room's middle
      let best: [number, number] | null = null, bestD = Infinity;
      const cx = bb.minX + bb.w / 2, cy = bb.minY + bb.d / 2;
      for (let ix = 1; ix < 8; ix++) for (let iy = 1; iy < 8; iy++) {
        const x = bb.minX + (bb.w * ix) / 8, y = bb.minY + (bb.d * iy) / 8;
        const dd = (x - cx) ** 2 + (y - cy) ** 2;
        if (dd < bestD && ok(x, y)) { bestD = dd; best = [x, y]; }
      }
      if (best) add(best[0], best[1]);
    }
  });
  return out;
}

/** lamp power by time of day: [facade, interior] */
const POWER: Record<TimeOfDay, [number, number]> = { day: [0.8, 0], evening: [1.5, 5.0], night: [1.3, 4.2] };
/** emissive level of the ceiling fittings' diffusers */
const GLOW: Record<TimeOfDay, number> = { day: 0, evening: 2.6, night: 2.4 };

export function Lamps() {
  const time = useGfx((s) => s.time);
  const floorMode = useStore((s) => s.floorMode);
  const active = useStore((s) => s.activeFloor);
  const all = useMemo(() => [...facadeLamps(), ...ceilingLamps()], []);
  const fittings = useMemo(() => all.filter((l) => l.interior), [all]);

  // ---- feed the shader's lamp list
  useLayoutEffect(() => {
    const vis = visibleFloorIds(floorMode, active);
    const [pf, pi] = POWER[time];
    let n = 0;
    for (const l of all) {
      const p = l.interior ? pi : pf;
      if (p <= 0 || n >= GFX_MAX_LAMPS) continue;
      const f = building.floors[l.floor];
      if (!f || !vis.has(f.id)) continue;
      // with the storey above removed (cut-away) a room is open to the sky: its ceiling fittings are gone too
      if (l.interior && floorMode !== 'all' && !vis.has(building.floors[l.floor + 1]?.id ?? f.id)) continue;
      gfxLampA[n].set(l.pos.x, l.pos.y, l.pos.z, l.range);
      gfxLampB[n].set(l.color.r * p, l.color.g * p, l.color.b * p, l.kind);
      n++;
    }
    gfxParams[1].x = n;
    return () => { gfxParams[1].x = 0; };
  }, [all, time, floorMode, active]);

  // ---- the fittings themselves: slim surface-mounted LED discs
  const mesh = useRef<THREE.InstancedMesh>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.5, emissive: new THREE.Color().setRGB(1.0, 0.84, 0.66), emissiveIntensity: 0 }), []);
  useEffect(() => { mat.emissiveIntensity = GLOW[time]; }, [mat, time]);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const vis = visibleFloorIds(floorMode, active);
    const o = new THREE.Object3D();
    fittings.forEach((l, i) => {
      const f = building.floors[l.floor];
      const shown = vis.has(f.id) && (floorMode === 'all' || vis.has(building.floors[l.floor + 1]?.id ?? f.id));
      o.position.set(l.pos.x, l.pos.y + 0.045, l.pos.z);
      o.scale.setScalar(shown ? 1 : 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [fittings, floorMode, active]);

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, fittings.length]} material={mat} frustumCulled={false} raycast={() => null}>
      <cylinderGeometry args={[0.11, 0.11, 0.028, 28]} />
    </instancedMesh>
  );
}
