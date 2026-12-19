// Core material registry (GFX layer). Physically based materials for the house shell, floors, joinery, glass and metals.
// Every merged geometry carries world-space box UVs in METRES, so `size` below = metres covered by one texture tile.
// Texture sets live in public/textures/core-<name>/ (CC0 — see public/textures/core-plaster/CREDITS.md).
// Browser only.
import * as THREE from 'three';
import './gfx/shaderPatch';

type Opts = THREE.MeshStandardMaterialParameters;
const std = (color: string, o: Opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });

// ---------------------------------------------------------------- textures
const loader = new THREE.TextureLoader();
const BASE = `${import.meta.env.BASE_URL}textures/`;
const allTextures: THREE.Texture[] = [];
let anisotropy = 8;

interface TexOpts { size?: number; sizeY?: number; rot?: number; srgb?: boolean }
function load(path: string, o: TexOpts = {}): THREE.Texture {
  const size = o.size ?? 1, sizeY = o.sizeY ?? size;
  const t = loader.load(BASE + path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / size, 1 / sizeY);
  if (o.rot) t.rotation = o.rot;
  t.anisotropy = anisotropy;
  if (o.srgb) t.colorSpace = THREE.SRGBColorSpace;
  allTextures.push(t);
  return t;
}

interface SetOpts extends TexOpts { color?: boolean; normal?: boolean | number; rough?: boolean }
/** { map, normalMap, roughnessMap } of a core texture set. `normal` may be a strength. */
function set(name: string, o: SetOpts = {}): Opts {
  const out: Opts = {};
  if (o.color !== false) out.map = load(`core-${name}/color.jpg`, { ...o, srgb: true });
  if (o.normal !== false) {
    out.normalMap = load(`core-${name}/normal.jpg`, o);
    const s = typeof o.normal === 'number' ? o.normal : 1;
    out.normalScale = new THREE.Vector2(s, s);
  }
  if (o.rough !== false) out.roughnessMap = load(`core-${name}/rough.jpg`, o);
  return out;
}

/** Anisotropic filtering level for every core texture (quality tiers). */
export function setTextureAnisotropy(n: number) {
  if (n === anisotropy) return;
  anisotropy = n;
  for (const t of allTextures) { t.anisotropy = n; if (t.image) t.needsUpdate = true; }
}

// ---------------------------------------------------------------- shader tweaks
/** Floor finishes are drawn on plain polygons without UVs: derive the UV from the world position (1 unit = 1 m). */
function worldUV<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', /* glsl */ `
	vec3 gfxWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
	vec2 gfxUv = vec2( gfxWorld.x, - gfxWorld.z );
	#define uv gfxUv
	#include <uv_vertex>
	#undef uv`);
  };
  m.customProgramCacheKey = () => 'gfx-world-uv';
  return m;
}

/**
 * Architectural glass. Seen from outdoors it is tinted, reflective glazing: the room behind reads darker by day and the
 * sky / sun reflect in it, strongly toward grazing angles (Fresnel). Seen from inside a room it is clear, so the view out
 * is unobstructed. Which of the two applies follows the camera (gfxP[1].y, driven by gfx/Lighting.tsx: 1 = outdoors);
 * gfxP[1].z scales the tint (lighter after dark, when lit rooms should glow through).
 * Reflections are added on top of what is seen through the pane (premultiplied blending), as real glass does.
 * Panes are thin boxes, so only front faces are drawn.
 */
function glassify<T extends THREE.MeshStandardMaterial>(m: T, outside: { alpha: number; f0: number; glow?: number }): T {
  m.transparent = true;
  m.premultipliedAlpha = true;
  m.depthWrite = false;
  m.side = THREE.FrontSide;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <opaque_fragment>', /* glsl */ `
	float gfxOut = gfxP[ 1 ].y;
	float gfxF0 = mix( 0.04, ${outside.f0.toFixed(3)}, gfxOut );
	float gfxFresnel = gfxF0 + ( 1.0 - gfxF0 ) * pow( 1.0 - saturate( dot( normalize( normal ), normalize( vViewPosition ) ) ), 5.0 );
	float gfxBase = mix( diffuseColor.a, ${outside.alpha.toFixed(3)} * gfxP[ 1 ].z, gfxOut );
	float gfxAlpha = clamp( gfxBase + ( 1.0 - gfxBase ) * gfxFresnel, 0.0, 1.0 );
	gl_FragColor = vec4( totalDiffuse * gfxBase + totalSpecular * ( gfxF0 / 0.04 ) + totalEmissiveRadiance, gfxAlpha );
	gl_FragColor.rgb += diffuseColor.rgb * ${(outside.glow ?? 0).toFixed(3)} * gfxP[ 1 ].w * ( 1.0 - gfxOut ); // daylight diffusing through obscure glass
	gl_FragColor.rgb = clamp( gl_FragColor.rgb, vec3( 0.0 ), vec3( 40.0 ) );`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => `gfx-glass-${outside.alpha}-${outside.f0}-${outside.glow ?? 0}`;
  return m;
}

/** A roof slab is one solid: screed on top, but its underside is the plastered, painted ceiling of the room below. */
function paintedSoffit<T extends THREE.MeshStandardMaterial>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
	if ( ( normalize( vNormal ) * mat3( viewMatrix ) ).y < -0.5 ) diffuseColor.rgb = vec3( 0.925, 0.91, 0.875 );`);
  };
  m.customProgramCacheKey = () => 'gfx-soffit';
  return m;
}

// ---------------------------------------------------------------- shared texture sets
const PLASTER = 2.6;   // m per tile: stretched a little so large walls show no repetition
const plasterExt = set('plaster', { size: PLASTER, normal: 0.55 });
const plasterInt = set('plaster', { size: 2.1, color: false, normal: 0.16, rough: false }); // interior putty + emulsion: smooth, even
const teakH = set('teak', { size: 1.0, normal: 0.6 });                       // grain runs horizontally
const teakV = set('teak', { size: 1.0, normal: 0.6, rot: Math.PI / 2 });     // grain runs vertically (doors)
const granite = set('granite', { size: 0.7, normal: 0.25 });
const steel = set('steel', { size: 0.5, color: false, normal: 0.35 });

export const materials: Record<string, THREE.Material> = {
  // ---- structure
  wallExt: std('#fbfaf6', { ...plasterExt, roughness: 1 }),
  parapet: std('#fbfaf6', { ...plasterExt, roughness: 1 }),
  column: std('#f8f7f3', { ...plasterExt, roughness: 1 }),
  wallInt: std('#f4efe4', { ...plasterInt, roughness: 0.86 }),
  slab: std('#f6f4ef', { ...set('plaster', { size: 3.1, color: false, normal: 0.1, rough: false }), roughness: 0.9 }),
  roof: paintedSoffit(std('#d9d6cf', { ...set('concrete', { size: 2.5, normal: 0.7 }), roughness: 1 })),
  stair: std('#ffffff', { ...granite, roughness: 1 }),
  lift: std('#44474a', { roughness: 0.55, metalness: 0.25 }),
  liftDoor: std('#cfd3d6', { ...steel, roughness: 1, metalness: 1 }),
  // ---- joinery (teak)
  frame: std('#c9905a', { ...teakH, roughness: 0.72 }),
  door: std('#c08a57', { ...teakV, roughness: 0.68 }),
  doorMain: std('#a8703f', { ...teakV, roughness: 0.6 }),
  sillStone: std('#b9b9b9', { ...granite, roughness: 1.6 }),
  // ---- metalwork
  gate: std('#2e3033', { roughness: 0.55, metalness: 0.6 }),
  rail: std('#c8cbce', { ...steel, roughness: 0.9, metalness: 1 }),
  metal: std('#c5c8cb', { ...steel, roughness: 0.8, metalness: 1 }),
  metalDark: std('#232527', { roughness: 0.45, metalness: 0.6 }),
  // ---- glass
  glass: glassify(new THREE.MeshStandardMaterial({ color: '#1a2421', roughness: 0.03, metalness: 0, opacity: 0.07 }), { alpha: 0.7, f0: 0.1 }),
  railGlass: glassify(new THREE.MeshStandardMaterial({ color: '#33423d', roughness: 0.04, metalness: 0, opacity: 0.1 }), { alpha: 0.12, f0: 0.06 }),
  frosted: glassify(new THREE.MeshStandardMaterial({ color: '#e9eeec', roughness: 0.55, metalness: 0, opacity: 0.8 }), { alpha: 0.86, f0: 0.05, glow: 0.55 }),
  // ---- floor finishes
  'floor:tile': worldUV(std('#ffffff', { ...set('tile', { size: 1.6, normal: 0.8 }), roughness: 1 })),            // 800 × 800 vitrified
  'floor:wood': worldUV(std('#f1e2cd', { ...set('oak', { size: 1.7, normal: 0.8 }), roughness: 0.9 })),            // 190 mm oak planks
  'floor:parking': worldUV(std('#e8e6e2', { ...set('pavers', { size: 1.92 }), roughness: 1 })),                   // interlocking concrete pavers
  'floor:stone': worldUV(std('#f2f0ec', { ...set('granite-tile', { size: 1.8, normal: 0.6 }), roughness: 0.75 })), // 600 × 900 granite
  'floor:terrace': worldUV(std('#f0e6da', { ...set('terrace', { size: 2.15 }), roughness: 1 })),                  // clay weathering tiles
  'floor:deck': worldUV(std('#d9c2a6', { ...set('deck', { size: 1.5 }), roughness: 1 })),
  'floor:bath': worldUV(std('#f4f1ec', { ...set('bath', { size: 1.8, normal: 0.8 }), roughness: 1 })),            // 300 × 300 anti-skid ceramic
  'floor:grass': worldUV(std('#ffffff', { ...set('grass', { size: 2.0 }), roughness: 1 })),
  // ---- legacy furniture keys (the furniture module registers its own `furn:` set; these stay sensible)
  wood: std('#c08a55', { ...teakH, roughness: 0.75 }),
  woodDark: std('#6e4a31', { ...teakH, roughness: 0.7 }),
  woodLight: std('#e6cfa8', { ...teakH, roughness: 0.8 }),
  fabric: std('#8a8f8c', { roughness: 0.95 }),
  fabricWhite: std('#efece5', { roughness: 0.95 }),
  fabricAccent: std('#5b7890', { roughness: 0.95 }),
  cabinet: std('#ece8e0', { roughness: 0.45 }),
  granite: std('#55565a', { ...granite, roughness: 1 }),
  appliance: std('#d9dcde', { ...steel, roughness: 0.9, metalness: 0.9 }),
  ceramic: std('#fbfbf9', { roughness: 0.12 }),
  pot: std('#a8684a', { roughness: 0.85 }),
  leaf: std('#4c7a3a', { roughness: 0.85 }),
  trunk: std('#6b4c35', { roughness: 1 }),
  carBody: std('#9aa7b4', { roughness: 0.28, metalness: 0.7 }),
  carGlass: std('#1d2529', { roughness: 0.06, metalness: 0.4 }),
  tyre: std('#161616', { roughness: 0.9 }),
  // ---- site
  grass: std('#ffffff', { ...set('grass', { size: 2.0 }), roughness: 1 }),
  plot: std('#e6e4df', { ...set('pavers', { size: 1.92 }), roughness: 1 }),
  setback: std('#e6e4df', { ...set('pavers', { size: 1.92 }), roughness: 1 }),
  road: std('#ffffff', { ...set('asphalt', { size: 4.0 }), roughness: 1 }),
};

/** Other modules (furniture, facade, context …) register their own materials here, with a key prefix. */
export function registerMaterials(rec: Record<string, THREE.Material>) {
  Object.assign(materials, rec);
}

export const fallbackMat = std('#cfcdc8');
export const getMat = (k: string) => materials[k] ?? fallbackMat;

/** selected-room tint: the same floor, washed with a calm warm highlight */
export const highlightMat = new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#c98a1a', emissiveIntensity: 0.22, roughness: 0.6 });

const XRAY_KEYS = ['wallExt', 'wallInt', 'parapet', 'column', 'frame', 'door', 'doorMain', 'sillStone'];
export function setXray(on: boolean) {
  for (const k of XRAY_KEYS) {
    const m = materials[k] as THREE.MeshStandardMaterial;
    m.transparent = on;
    m.opacity = on ? 0.18 : 1;
    m.depthWrite = !on;
    m.needsUpdate = true;
  }
}

/** materials that should not cast shadows */
export const NO_SHADOW = new Set(['glass', 'frosted', 'railGlass']);
