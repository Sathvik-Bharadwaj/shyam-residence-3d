// Daylight rig (GFX layer): photographed sky (background + image-based light), a sun matched to it with a two-cascade
// shadow, a top-down "sky visibility" map for interiors, aerial haze and a far ground that fades into the horizon.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { building } from '../model';
import { useStore } from '../store';
import { K, pointInPoly } from '../units';
import { gfxParams } from './shaderPatch';
import { TIERS, useGfx, type TimeOfDay } from './store';
import { loading } from './loading';

const ENV = `${import.meta.env.BASE_URL}env/`;

// ---- the sky photograph (Poly Haven "Kloofendal 48d Partly Cloudy (Pure Sky)", CC0): where its sun is
const HDR_SUN_U = 0.59505;                      // equirect u of the sun disc
const SUN_ELEV = THREE.MathUtils.degToRad(47.9);
// ---- where we want the sun over the site (compass degrees): a mid-afternoon sun a little south of west, so the west (front)
// elevation is in full sun and the south elevation is raked by it — every frame and projection throws a readable shadow
const SUN_AZIMUTH = THREE.MathUtils.degToRad(256);

const phiHdr = (HDR_SUN_U - 0.5) * Math.PI * 2;
const phiTarget = Math.atan2(-Math.cos(SUN_AZIMUTH), Math.sin(SUN_AZIMUTH));
/** rotation of the sky about +Y (world) that puts its sun at SUN_AZIMUTH */
export const SKY_ROT = phiHdr - phiTarget;
/** unit vector pointing AT the sun (world: +X east, +Y up, +Z south) */
export const SUN_DIR = new THREE.Vector3(
  Math.cos(phiTarget) * Math.cos(SUN_ELEV), Math.sin(SUN_ELEV), Math.sin(phiTarget) * Math.cos(SUN_ELEV),
);

const c = building.bounds.center;

interface Look {
  sun: number; sunColor: THREE.ColorRepresentation;    // direct sun irradiance
  env: number;                                          // image-based sky light
  sky: number; skyTint: [number, number, number];       // visible sky
  glow: [number, number, number];                       // warm band on the western horizon
  fill: number; fillSky: THREE.ColorRepresentation; fillGround: THREE.ColorRepresentation; // interior bounce / lamps
  indoorSky: number;                                    // how much sky light reaches under a roof
  exposure: number; fog: number;
  glassTint: number;                                    // strength of the glazing tint seen from outdoors
}
/** The photographed sky's horizon colour (scene-linear). Haze and the far ground fade to exactly this. */
const HORIZON: [number, number, number] = [0.74, 0.8, 0.92];
export const LOOKS: Record<TimeOfDay, Look> = {
  day: {
    sun: 4.3, sunColor: new THREE.Color().setRGB(1.0, 0.975, 0.9),
    env: 1.25, sky: 1.6, skyTint: [1, 1, 1], glow: [0, 0, 0],
    fill: 1.7, fillSky: new THREE.Color().setRGB(1.0, 0.965, 0.9), fillGround: new THREE.Color().setRGB(0.92, 0.85, 0.76),
    indoorSky: 0.34, exposure: 0.72, fog: 0.0021, glassTint: 1,
  },
  evening: {
    sun: 0.0, sunColor: '#ffffff',
    env: 0.15, sky: 0.13, skyTint: [0.72, 0.86, 1.3], glow: [0.2, 0.09, 0.035],
    fill: 0.55, fillSky: new THREE.Color().setRGB(1.0, 0.74, 0.46), fillGround: new THREE.Color().setRGB(0.9, 0.62, 0.38),
    indoorSky: 0.6, exposure: 1.5, fog: 0.0021, glassTint: 0.4,
  },
  night: {
    sun: 0.012, sunColor: new THREE.Color().setRGB(0.6, 0.72, 1.0),
    env: 0.014, sky: 0.01, skyTint: [0.6, 0.78, 1.35], glow: [0, 0, 0],
    fill: 0.42, fillSky: new THREE.Color().setRGB(1.0, 0.72, 0.43), fillGround: new THREE.Color().setRGB(0.9, 0.6, 0.36),
    indoorSky: 0.6, exposure: 1.9, fog: 0.0021, glassTint: 0.4,
  },
};

// ---------------------------------------------------------------- sky dome
const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
	vDir = position;
	vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
	gl_Position = p.xyww;
}`;
const skyFrag = /* glsl */ `
uniform sampler2D map;
uniform float uRot;
uniform float uSpan;       // radians of elevation covered by the image, from the zenith down
uniform vec3 uTint;        // includes intensity
uniform vec3 uHorizon;     // colour at / below the horizon (matches the scene fog)
uniform vec3 uGlow;
uniform vec3 uGlowDir;
varying vec3 vDir;
void main() {
	vec3 d = normalize( vDir );
	float cs = cos( uRot ), sn = sin( uRot );
	vec3 r = vec3( cs * d.x - sn * d.z, d.y, sn * d.x + cs * d.z );
	float u = atan( r.z, r.x ) * 0.15915494309 + 0.5;
	float el = asin( clamp( r.y, -1.0, 1.0 ) );
	float t = clamp( ( 1.57079632679 - el ) / uSpan, 0.0, 1.0 );
	vec3 e = pow( texture2D( map, vec2( u, 1.0 - t ) ).rgb, vec3( 2.2 ) );
	vec3 col = e / max( 1.0 - e, 0.0164 ) * uTint;
	// haze: the sky melts into the fog colour at the horizon so distant ground and sky meet without an edge
	float h = smoothstep( -0.012, 0.11, d.y );
	col = mix( uHorizon, col, h * ( 0.35 + 0.65 * h ) * 0.84 ); // 0.84: a veil of airlight keeps the zenith from going inky
	float g = max( dot( normalize( vec3( d.x, 0.0, d.z ) ), uGlowDir ), 0.0 );
	col += uGlow * pow( g, 3.0 ) * exp( - max( d.y, 0.0 ) * 7.0 );
	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

function useSky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: skyVert, fragmentShader: skyFrag,
    uniforms: {
      map: { value: null as THREE.Texture | null }, uRot: { value: SKY_ROT }, uSpan: { value: (1136 / 2048) * Math.PI },
      uTint: { value: new THREE.Vector3(1, 1, 1) }, uHorizon: { value: new THREE.Vector3(...HORIZON) },
      uGlow: { value: new THREE.Vector3() }, uGlowDir: { value: new THREE.Vector3(-1, 0, 0.25).normalize() },
    },
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
  }), []);
  useEffect(() => {
    const done = loading.begin('sky');
    const t = new THREE.TextureLoader().load(`${ENV}sky.jpg`, () => { done(); }, undefined, () => done());
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
    t.colorSpace = THREE.NoColorSpace;
    mat.uniforms.map.value = t;
    return () => { t.dispose(); };
  }, [mat]);
  return mat;
}

// ---------------------------------------------------------------- exposure follows the camera indoors
/** extra exposure inside a room (×2 ≈ one stop): rooms read bright from within, the view out of the windows runs hot */
const INDOOR_BOOST = 1.0;
const OPEN_FINISH = new Set(['terrace', 'grass']);
const HALF_FINISH = new Set(['deck', 'parking']);
function indoorAmount(p: THREE.Vector3): number {
  for (const f of building.floors) {
    if (p.y < f.elevation || p.y > f.top + 0.2) continue;
    const x = p.x / K, y = -p.z / K;
    for (const r of f.rooms) {
      if (!pointInPoly(x, y, r.room.poly)) continue;
      return OPEN_FINISH.has(r.finish) ? 0 : HALF_FINISH.has(r.finish) ? 0.45 : 1;
    }
  }
  return 0;
}

// ---------------------------------------------------------------- the rig
export const gfxDebug = { shadowUpdates: 0, freezeShadows: false };
if (typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__gfxDebug = gfxDebug;
if (typeof window !== 'undefined') (window as unknown as { __gfxLooks: unknown }).__gfxLooks = LOOKS; // live tuning from the console

export function Lighting() {
  const { scene, gl, camera } = useThree();
  const tier = useGfx((s) => s.tier);
  const time = useGfx((s) => s.time);
  const T = TIERS[tier];
  const look = LOOKS[time];
  const sky = useSky();

  const sun = useRef<THREE.DirectionalLight>(null);
  const far = useRef<THREE.DirectionalLight>(null);
  const zen = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const target = useMemo(() => { const o = new THREE.Object3D(); o.position.copy(c); return o; }, []);
  const dirty = useRef(8);      // frames for which the slow shadow maps must still be refreshed
  const frame = useRef(0);
  const exposureBoost = useRef(1);

  // ---- image-based light
  useEffect(() => {
    const done = loading.begin('env');
    let disposed = false;
    let tex: THREE.DataTexture | null = null;
    new RGBELoader().load(`${ENV}sky-ibl.hdr`, (t) => {
      if (disposed) { t.dispose(); return; }
      tex = t;
      t.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = t;
      scene.environmentRotation.set(0, SKY_ROT, 0);
      done();
    }, undefined, () => done());
    return () => { disposed = true; scene.environment = null; tex?.dispose(); };
  }, [scene]);

  // ---- haze
  useLayoutEffect(() => {
    scene.fog = new THREE.FogExp2(0xffffff, look.fog);
    scene.background = null;
    return () => { scene.fog = null; };
  }, [scene]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- time of day
  useLayoutEffect(() => {
    const k = look.sky;
    const tint = look.skyTint;
    sky.uniforms.uTint.value.set(tint[0] * k, tint[1] * k, tint[2] * k);
    const hz = new THREE.Vector3(HORIZON[0] * tint[0] * k + look.glow[0] * 0.12, HORIZON[1] * tint[1] * k + look.glow[1] * 0.12, HORIZON[2] * tint[2] * k + look.glow[2] * 0.12);
    sky.uniforms.uHorizon.value.copy(hz);
    sky.uniforms.uGlow.value.set(...look.glow);
    (scene.fog as THREE.FogExp2).color.setRGB(hz.x, hz.y, hz.z);
    (scene.fog as THREE.FogExp2).density = look.fog;
    scene.environmentIntensity = look.env;
    gfxParams[0].set(1, look.indoorSky, look.indoorSky, 0);
    gfxParams[1].z = look.glassTint;
    gfxParams[1].w = Math.min(1, look.sky);
    if (sun.current) { sun.current.intensity = look.sun; sun.current.color.set(look.sunColor); }
    if (hemi.current) { hemi.current.intensity = look.fill; hemi.current.color.set(look.fillSky); hemi.current.groundColor.set(look.fillGround); }
  }, [look, scene, sky]);

  // ---- shadow cameras (static: fitted once to the site, so shadows never swim)
  useLayoutEffect(() => {
    const s = sun.current!, f = far.current!, z = zen.current!;
    for (const l of [s, f, z]) { l.target = target; l.shadow.autoUpdate = false; }
    const fit = (l: THREE.DirectionalLight, dir: THREE.Vector3, dist: number, half: number, near: number, farZ: number) => {
      l.position.copy(c).addScaledVector(dir, dist);
      const cam = l.shadow.camera;
      cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.near = near; cam.far = farZ;
      cam.updateProjectionMatrix();
    };
    fit(s, SUN_DIR, 90, 36, 20, 170);    // crisp cascade: the house and ≈30 m of street on every side
    fit(f, SUN_DIR, 420, 170, 40, 800);  // soft cascade: the neighbourhood out to where haze takes over
    z.shadow.camera.up.set(0, 0, -1);
    fit(z, new THREE.Vector3(0, 1, 0), 60 - c.y, 20, 1, 70);
    s.shadow.bias = -0.00012; s.shadow.normalBias = 0.026;
    f.shadow.bias = -0.0006; f.shadow.normalBias = 0.26;
    z.shadow.bias = -0.0004; z.shadow.normalBias = 1.0; // 1 m along the normal: clears eaves and frames outside, stays under the roof inside
    dirty.current = 8;
  }, [target]);

  // ---- shadow resolution per tier
  useLayoutEffect(() => {
    const sizes: [THREE.DirectionalLight | null, number][] = [[sun.current, T.shadowNear], [far.current, T.shadowFar], [zen.current, T.shadowSky]];
    for (const [l, n] of sizes) {
      if (!l || l.shadow.mapSize.x === n) continue;
      l.shadow.mapSize.set(n, n);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
    dirty.current = 8;
  }, [T]);

  // ---- anything that changes what is visible → refresh the slow maps
  useEffect(() => useStore.subscribe(() => { dirty.current = 6; }), []);

  const geoCount = useRef(-1);
  const motion = useRef({ casters: [] as THREE.Object3D[], hash: 0, left: 0 });
  useFrame((_, dt) => {
    const n = ++frame.current;
    const s = sun.current, f = far.current, z = zen.current;
    if (!s || !f || !z) return;
    // geometry arriving late (other modules, lazy assets) also dirties the maps
    const g = gl.info.memory.geometries;
    if (g !== geoCount.current) { geoCount.current = g; dirty.current = Math.max(dirty.current, 3); }
    // The sun never moves, so its maps are redrawn only when something changed: a store / geometry change (dirty), or a
    // shadow caster that moved (doors, shutters, the lift) — detected by a checksum of the casters' world matrices.
    const m = motion.current;
    if (n % 120 === 1 || dirty.current > 0) {
      m.casters.length = 0;
      scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.castShadow) m.casters.push(o); });
    }
    let h = m.casters.length;
    for (const o of m.casters) {
      const e = o.matrixWorld.elements;
      h += (o.visible ? 1 : 0) + e[0] * 1.3 + e[2] * 13.1 + e[5] * 2.1 + e[10] * 3.7 + e[12] * 5.3 + e[13] * 7.9 + e[14] * 11.3;
    }
    if (h !== m.hash) { m.hash = h; m.left = T.shadowEvery + 1; }
    const moved = m.left > 0 && (m.left === 1 || n % T.shadowEvery === 0); // throttled while moving, exact once at rest
    if (m.left > 0) m.left--;
    if (!gfxDebug.freezeShadows && (dirty.current > 0 || moved || n % 600 === 0)) { s.shadow.needsUpdate = true; gfxDebug.shadowUpdates++; }
    if (dirty.current > 0 || n % 600 === 300) f.shadow.needsUpdate = true;
    if (dirty.current > 0 || n % 600 === 450) z.shadow.needsUpdate = true;
    if (dirty.current > 0) dirty.current--;

    // exposure: a little more open indoors, the way a camera (or the eye) would be
    const st = useStore.getState();
    const want = st.mode === 'walk' || st.floorMode === 'all' ? 1 + INDOOR_BOOST * indoorAmount(camera.position) : 1;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) / 0.55);
    exposureBoost.current += (want - exposureBoost.current) * k;
    gfxParams[1].y = 1 - THREE.MathUtils.clamp((exposureBoost.current - 1) / INDOOR_BOOST, 0, 1); // glass: outdoor look ↔ clear
    gl.toneMappingExposure = LOOKS[useGfx.getState().time].exposure * (time === 'day' ? exposureBoost.current : 1);
  });

  return (
    <>
      {/* order matters: #0 sun, #1 far cascade, #2 sky visibility (see shaderPatch.ts) */}
      <directionalLight ref={sun} castShadow intensity={look.sun} />
      <directionalLight ref={far} castShadow color="#000000" intensity={1} />
      <directionalLight ref={zen} castShadow color="#000000" intensity={1} />
      <primitive object={target} />
      <hemisphereLight ref={hemi} intensity={look.fill} />
      <mesh material={sky} renderOrder={1000} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[1, 48, 24]} />
      </mesh>
      {/* far ground: runs out to where the haze has fully taken over */}
      <mesh rotation-x={-Math.PI / 2} position={[c.x, -0.3, c.z]} raycast={() => null}>
        <circleGeometry args={[2400, 64]} />
        <meshStandardMaterial color="#8f8b82" roughness={1} />
      </mesh>
    </>
  );
}
