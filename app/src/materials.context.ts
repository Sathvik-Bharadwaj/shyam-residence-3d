// Materials for neighbourhood surroundings. Keys are prefixed 'ctx:' and registered into the shared registry (materials.ts).
// Browser only. For tiling PBR textures use pbr()/tex() from './textures' (files under app/public/textures/ctx-<name>/).
import * as THREE from 'three';
import { NO_SHADOW, registerMaterials } from './materials';
import { tex } from './textures';
import { makeFacadeAtlas, makeLeafAtlas, MASK_SIZE } from './context/textures';
import { HOUSE } from './context/data';

const atlas = makeFacadeAtlas();
const leafMap = makeLeafAtlas();

// ---------------------------------------------------------------- ground: one plane, layered by a classification mask
// (carriageway signed distance, building distance, green areas) — junctions and kerb lines come out of the mask, so there
// is no overlapping road geometry and nothing to z-fight.
export const groundUniforms = {
  tCtxMask: { value: null as THREE.Texture | null },
  tCtxPaver: { value: tex('ctx-pavers/color.jpg', 1, true) },
  tCtxYard: { value: tex('ctx-concrete/color.jpg', 1, true) },
  tCtxGrass: { value: tex('ctx-grass/color.jpg', 1, true) },
  tCtxSoil: { value: tex('ctx-soil/color.jpg', 1, true) },
  uCtxCenter: { value: new THREE.Vector2(HOUSE.cx, -HOUSE.cy) },
  uCtxSize: { value: MASK_SIZE },
  uCtxFar: { value: new THREE.Color('#8d8a82') },
};
for (const k of ['tCtxPaver', 'tCtxYard', 'tCtxGrass', 'tCtxSoil'] as const) groundUniforms[k].value.repeat.set(1, 1);

const ground = new THREE.MeshStandardMaterial({
  color: '#ffffff', roughness: 0.94, metalness: 0,
  map: tex('ctx-asphalt/color.jpg', 1, true),
  normalMap: tex('ctx-asphalt/normal.jpg', 3.6),
  normalScale: new THREE.Vector2(0.9, 0.9),
});
ground.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, groundUniforms);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vCtxWorld;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCtxWorld = (modelMatrix * vec4(transformed, 1.0)).xz;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
varying vec2 vCtxWorld;
uniform sampler2D tCtxMask, tCtxPaver, tCtxYard, tCtxGrass, tCtxSoil;
uniform vec2 uCtxCenter; uniform float uCtxSize; uniform vec3 uCtxFar;
float ctxNormalK = 1.0;`)
    .replace('#include <map_fragment>', `
{
  vec2 wp = vCtxWorld;
  vec2 muv = (wp - uCtxCenter) / uCtxSize + 0.5;
  vec4 m = texture2D(tCtxMask, clamp(muv, 0.001, 0.999));
  float dRoad = m.r;                         // metres to the carriageway edge (< 0 on asphalt)
  float dBld = m.b;                          // metres to the nearest building
  float nz = m.a;
  vec2 uvw = vec2(wp.x, -wp.y);
  vec3 asphalt = texture2D(map, uvw / 3.6).rgb;
  vec3 asphalt2 = texture2D(map, uvw / 13.7 + 0.37).rgb;
  asphalt = mix(asphalt, asphalt2, 0.35) * mix(0.78, 1.12, nz);
  vec3 paver = texture2D(tCtxPaver, uvw / 1.7).rgb * vec3(1.28, 1.2, 1.14);
  vec3 yard = texture2D(tCtxYard, uvw / 3.3).rgb * mix(0.85, 1.05, nz);
  vec3 grass = texture2D(tCtxGrass, uvw / 3.1).rgb;
  vec3 soil = texture2D(tCtxSoil, uvw / 2.3).rgb * vec3(0.9, 0.95, 1.0);
  // open ground away from buildings: red earth with scrubby grass; parks: grass
  float open = smoothstep(2.4, 4.6, dBld);
  vec3 earth = mix(soil, grass, smoothstep(0.42, 0.62, nz));
  vec3 col = mix(yard, earth, open * 0.85);
  col = mix(col, mix(grass, soil, smoothstep(0.62, 0.8, nz) * 0.5), m.g);
  // footpath / drain-slab band along every carriageway
  float wPath = 1.0 - smoothstep(1.2, 1.26, dRoad);
  col = mix(col, paver, wPath);
  // kerb stones
  float kerb = smoothstep(0.0, 0.015, dRoad) * (1.0 - smoothstep(0.14, 0.155, dRoad));
  float kerbJoint = step(0.06, fract((uvw.x + uvw.y) / 0.9));
  col = mix(col, vec3(0.33, 0.325, 0.31) * mix(0.8, 1.0, kerbJoint), kerb);
  // asphalt with dusty, lighter shoulders
  float wRoad = 1.0 - smoothstep(-0.02, 0.02, dRoad);
  float dust = smoothstep(-1.1, -0.05, dRoad);
  asphalt = mix(asphalt, vec3(0.25, 0.235, 0.21), dust * 0.45);
  col = mix(col, asphalt, wRoad);
  // contact darkening against walls
  col *= mix(0.7, 1.0, smoothstep(0.0, 1.3, dBld));
  // beyond the mapped square: neutral dusty ground
  float edge = max(abs(muv.x - 0.5), abs(muv.y - 0.5));
  float inside = 1.0 - smoothstep(0.455, 0.495, edge);
  col = mix(uCtxFar, col, inside);
  ctxNormalK = wRoad * inside * 0.9 + 0.1 * inside;
  diffuseColor.rgb *= col;
}`)
    .replace('#include <normal_fragment_maps>', `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale * ctxNormalK;
  normal = normalize( tbn * mapN );
#endif`);
};
ground.customProgramCacheKey = () => 'ctx-ground-v1';

// ---------------------------------------------------------------- foliage: alpha-tested cards, lit with the crown normal on both faces
const leaf = new THREE.MeshStandardMaterial({ map: leafMap, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
leaf.onBeforeCompile = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
};
leaf.customProgramCacheKey = () => 'ctx-leaf-v1';
/** depth material so alpha-tested crowns cast leaf-shaped shadows */
export const leafDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafMap, alphaTest: 0.42, side: THREE.DoubleSide });

registerMaterials({
  'ctx:ground': ground,
  'ctx:wall': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, map: tex('ctx-plaster/color.jpg', 2.6, true), normalMap: tex('ctx-plaster/normal.jpg', 2.6), normalScale: new THREE.Vector2(0.6, 0.6) }),
  'ctx:facade': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, map: atlas.map, roughnessMap: atlas.rough }),
  'ctx:glass': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0, envMapIntensity: 1.5 }),
  'ctx:paint': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 }),
  'ctx:car': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.35, envMapIntensity: 1.2 }),
  'ctx:far': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }),
  'ctx:bark': new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: tex('ctx-bark/color.jpg', 1.4, true) }),
  'ctx:leaf': leaf,
});
NO_SHADOW.add('ctx:ground'); NO_SHADOW.add('ctx:far');
