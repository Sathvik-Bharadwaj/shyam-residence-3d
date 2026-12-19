// Assembles the neighbourhood into a short list of merged meshes (browser side; geometry itself is built by pure modules).
import * as THREE from 'three';
import { getMat } from '../materials';
import { groundUniforms, leafDepthMaterial } from '../materials.context';
import { buildFarRing, buildNeighbourhood } from './buildings';
import { HOUSE } from './data';
import { buildFarTrees, buildPoles, buildTrees } from './props';
import { makeGroundMask } from './textures';
import { buildVehicles } from './vehicles';
import { SITE_GROUND_Y } from './index';
import type { GeoWriter } from './writer';

export interface CtxMesh { key: string; geometry: THREE.BufferGeometry; material: THREE.Material; cast: boolean; receive: boolean; depth?: THREE.Material; pick?: boolean }
export interface CtxScene { meshes: CtxMesh[]; triangles: number; ms: number }

let cached: CtxScene | null = null;

export function buildContextScene(): CtxScene {
  if (cached) return cached;
  const t0 = performance.now();
  const meshes: CtxMesh[] = [];
  let triangles = 0;
  const add = (key: string, w: GeoWriter, mat: string, cast: boolean, receive = true, depth?: THREE.Material) => {
    const n = w.triangles; const g = w.build(); if (!g) return;
    triangles += n; meshes.push({ key, geometry: g, material: getMat(mat), cast, receive, depth });
  };
  const Y = SITE_GROUND_Y;

  // ground: one large quad (UV = world metres)
  {
    groundUniforms.tCtxMask.value = makeGroundMask();
    const R = 1500, cx = HOUSE.cx, cz = -HOUSE.cy;
    const g = new THREE.BufferGeometry();
    const P = [cx - R, Y, cz + R, cx + R, Y, cz + R, cx + R, Y, cz - R, cx - R, Y, cz + R, cx + R, Y, cz - R, cx - R, Y, cz - R];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    const uv: number[] = []; for (let i = 0; i < P.length; i += 3) uv.push(P[i], -P[i + 2]);
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.computeBoundingSphere(); g.computeBoundingBox();
    meshes.push({ key: 'ground', geometry: g, material: getMat('ctx:ground'), cast: false, receive: true, pick: true }); triangles += 2;
  }

  const { near, mid } = buildNeighbourhood(Y);
  add('near-wall', near.wall, 'ctx:wall', true); add('near-facade', near.facade, 'ctx:facade', true);
  add('near-glass', near.glass, 'ctx:glass', false); add('near-paint', near.paint, 'ctx:paint', true);
  mid.forEach((m, i) => {
    add(`mid${i}-wall`, m.wall, 'ctx:wall', false); add(`mid${i}-facade`, m.facade, 'ctx:facade', false);
    add(`mid${i}-paint`, m.paint, 'ctx:paint', false); add(`mid${i}-glass`, m.glass, 'ctx:glass', false);
  });
  buildFarRing(Y).forEach((w, i) => add(`far${i}`, w, 'ctx:far', false, false));
  add('far-trees', buildFarTrees(Y), 'ctx:far', false, false);

  const tr = buildTrees(Y);
  add('tree-hi-trunk', tr.hiTrunk, 'ctx:bark', true); add('tree-hi-leaf', tr.hiLeaf, 'ctx:leaf', true, true, leafDepthMaterial);
  add('tree-lo-trunk', tr.loTrunk, 'ctx:bark', false); add('tree-lo-leaf', tr.loLeaf, 'ctx:leaf', false);

  add('poles', buildPoles(Y).geo, 'ctx:paint', true);

  const veh = buildVehicles(Y);
  add('veh-body', veh.body, 'ctx:car', true); add('veh-glass', veh.glass, 'ctx:glass', false); add('veh-dark', veh.dark, 'ctx:paint', true);

  cached = { meshes, triangles, ms: performance.now() - t0 };
  (window as unknown as { __ctxStats?: unknown }).__ctxStats = { triangles, drawCalls: meshes.length, buildMs: Math.round(cached.ms), parts: meshes.map((m) => [m.key, m.geometry.getAttribute('position').count / 3]) };
  return cached;
}
