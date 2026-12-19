// Materials for furniture & interior fittings. Keys are prefixed 'furn:' and registered into the shared registry (materials.ts).
// Browser only. Geometry carries world-space box UVs in METRES, so `size` = metres covered by one texture tile.
// Texture sets: public/textures/furn-*/ (CC0, see public/textures/furn-teak/CREDITS.md); stone / tile maps are generated on a canvas.
import * as THREE from 'three';
import { NO_SHADOW, registerMaterials } from './materials';

type Opts = THREE.MeshStandardMaterialParameters;
const std = (color: string, o: Opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });
const phys = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o);

// ---------------------------------------------------------------- textures
const loader = new THREE.TextureLoader();
const BASE = `${import.meta.env.BASE_URL}textures/`;
const HALF = Math.PI / 2;

/** own loader (rotation-aware; every call makes its own Texture so rotated / unrotated variants can share one image from the HTTP cache) */
function tx(path: string, size: number, o: { rot?: boolean; srgb?: boolean; sizeY?: number } = {}): THREE.Texture {
  const t = loader.load(BASE + path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / size, 1 / (o.sizeY ?? size));
  if (o.rot) t.rotation = HALF;
  t.anisotropy = 8;
  if (o.srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const nrm = (name: string, size: number, strength = 1): Opts => ({ normalMap: tx(`furn-${name}/normal.jpg`, size), normalScale: new THREE.Vector2(strength, strength) });

/** veneer: `rot` turns the grain by 90° */
function veneer(name: string, rot: boolean, tint: string, size = 0.9, rough = 0.5): THREE.Material {
  return std(tint, {
    map: tx(`furn-${name}/color.jpg`, size, { rot, srgb: true }),
    normalMap: tx(`furn-${name}/normal.jpg`, size, { rot }), normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: tx(`furn-${name}/rough.jpg`, size, { rot }), roughness: rough * 1.6, envMapIntensity: 0.7,
  });
}

// ---------------------------------------------------------------- generated maps (stone, tile, PV cells)
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function canvasTex(px: number, size: number, draw: (c: CanvasRenderingContext2D, px: number) => void, sizeY = size): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const c = cv.getContext('2d');
  if (!c) return null;
  draw(c, px);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / size, 1 / sizeY);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const mapOf = (t: THREE.Texture | null): Opts => (t ? { map: t } : {});

/** white marble with soft grey veining (tileable: every vein is drawn 9× on a wrapped grid) */
const marbleTex = canvasTex(1024, 2.4, (c, px) => {
  const r = rng(11);
  c.fillStyle = '#f3f1ec'; c.fillRect(0, 0, px, px);
  for (let i = 0; i < 26; i++) {
    const bold = i < 7;
    let x = r() * px, y = r() * px, a = r() * 6.28;
    const pts: [number, number][] = [[x, y]];
    for (let j = 0; j < 14; j++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * px * 0.05; y += Math.sin(a) * px * 0.05; pts.push([x, y]); }
    c.strokeStyle = bold ? `rgba(120,122,128,${0.16 + r() * 0.14})` : `rgba(150,150,154,${0.08 + r() * 0.08})`;
    c.lineWidth = bold ? 1.5 + r() * 3 : 0.8 + r();
    c.filter = `blur(${bold ? 2.2 : 0.8}px)`;
    for (const ox of [-px, 0, px]) for (const oy of [-px, 0, px]) { c.beginPath(); pts.forEach(([px_, py_], k) => (k ? c.lineTo(px_ + ox, py_ + oy) : c.moveTo(px_ + ox, py_ + oy))); c.stroke(); }
  }
  c.filter = 'none';
});
/** speckled stone: dark "black galaxy" granite or pale quartz */
const speckle = (bg: string, dots: [string, number, number][], seed: number) => canvasTex(512, 0.5, (c, px) => {
  const r = rng(seed);
  c.fillStyle = bg; c.fillRect(0, 0, px, px);
  for (const [col, n, rad] of dots) { c.fillStyle = col; for (let i = 0; i < n; i++) { c.beginPath(); c.arc(r() * px, r() * px, rad * (0.4 + r()), 0, 6.3); c.fill(); } }
});
const graniteTex = speckle('#141517', [['rgba(70,72,78,0.55)', 2600, 1.6], ['rgba(190,170,120,0.55)', 380, 1.0], ['rgba(230,230,235,0.5)', 260, 0.8]], 3);
const quartzTex = speckle('#efede8', [['rgba(205,202,196,0.5)', 2200, 1.4], ['rgba(250,250,250,0.7)', 1400, 1.2], ['rgba(170,168,164,0.35)', 300, 0.9]], 5);
const pebbleTex = speckle('#bdb7aa', [['rgba(235,232,224,0.9)', 900, 7], ['rgba(150,144,134,0.85)', 700, 6], ['rgba(205,198,186,0.9)', 800, 6], ['rgba(110,104,96,0.5)', 300, 4]], 9);
/** glossy white subway tile, brick bond (one canvas = 0.6 m × 0.6 m: tiles 300 × 75 mm) */
const subwayTex = canvasTex(512, 0.6, (c, px) => {
  const r = rng(21);
  c.fillStyle = '#b9b6ae'; c.fillRect(0, 0, px, px);
  const th = px / 8, tw = px / 2, g = 2;
  for (let row = 0; row < 8; row++) for (let i = -1; i < 3; i++) {
    const v = 236 + Math.floor(r() * 10);
    c.fillStyle = `rgb(${v},${v - 1},${v - 5})`;
    c.fillRect(i * tw + (row % 2 ? tw / 2 : 0) + g / 2, row * th + g / 2, tw - g, th - g);
  }
});
/** PV module: dark blue cells with fine bus bars (one canvas = 1 m) */
const pvTex = canvasTex(512, 1, (c, px) => {
  c.fillStyle = '#c9ced4'; c.fillRect(0, 0, px, px);
  const n = 6, s = px / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    c.fillStyle = '#101b3a'; c.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
    c.fillStyle = 'rgba(160,175,200,0.35)'; for (let b = 1; b < 4; b++) c.fillRect(i * s + (s * b) / 4, j * s + 1.5, 1, s - 3);
  }
});

// ---------------------------------------------------------------- material families
const fabric = (color: string, weave: 'boucle' | 'linen', strength = 1, o: Opts = {}) => std(color, { ...nrm(weave, weave === 'boucle' ? 0.22 : 0.16, strength), roughness: 1, ...o });
/** velvet-like accent fabric (sheen lobe) */
const velvet = (color: string, sheen: string) => phys({ color, roughness: 0.95, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(sheen), ...nrm('linen', 0.14, 0.5) } as THREE.MeshPhysicalMaterialParameters);
const leaf = (color: string, rough = 0.6, glow = 0.1) => std(color, { roughness: rough, side: THREE.DoubleSide, emissive: new THREE.Color(color), emissiveIntensity: glow, envMapIntensity: 0.6 });
const metal = (color: string, rough: number, metalness = 1) => std(color, { roughness: rough, metalness });
const paint = (color: string, metalness = 0.45) => phys({ color, roughness: 0.42, metalness, clearcoat: 1, clearcoatRoughness: 0.05 });
const glow = (color: string, emissive: string, intensity: number, o: Opts = {}) => std(color, { emissive: new THREE.Color(emissive), emissiveIntensity: intensity, roughness: 0.5, ...o });
const clear = (color: string, opacity: number, o: THREE.MeshPhysicalMaterialParameters = {}) => phys({ color, roughness: 0.04, metalness: 0, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2, ...o });

registerMaterials({
  // ---- timber veneers (base key: grain along world U / horizontal on upright faces; ':v' = grain vertical)
  'furn:teak': veneer('teak', false, '#f2e6d8'),
  'furn:teak:v': veneer('teak', true, '#f2e6d8'),
  'furn:walnut': veneer('walnut', false, '#a48b78'),
  'furn:walnut:v': veneer('walnut', true, '#a48b78'),
  'furn:oak': veneer('oak', true, '#fff6ea'),
  'furn:oak:v': veneer('oak', false, '#fff6ea'),
  // ---- lacquer / laminate
  'furn:lacquerWhite': std('#f0eee9', { roughness: 0.38 }),
  'furn:lacquerGreige': std('#b7afa2', { roughness: 0.42 }),
  'furn:lacquerSage': std('#8b9884', { roughness: 0.45 }),
  'furn:lacquerDark': std('#2d3033', { roughness: 0.42 }),
  'furn:shadow': std('#0b0b0c', { roughness: 1, envMapIntensity: 0.2 }),
  // ---- upholstery & textiles
  'furn:boucleIvory': fabric('#e7e1d4', 'boucle', 1.3),
  'furn:linenBeige': fabric('#cbbda6', 'linen', 0.9),
  'furn:linenGrey': fabric('#8d908f', 'linen', 0.9),
  'furn:linenWhite': fabric('#f0ede7', 'linen', 0.6),
  'furn:mattress': fabric('#f4f2ee', 'linen', 0.4),
  'furn:fabricCharcoal': fabric('#3a3c3f', 'linen', 0.9),
  'furn:fabricSage': velvet('#76866a', '#b9c7ab'),
  'furn:fabricRust': velvet('#a2512c', '#e0a17f'),
  'furn:fabricMustard': velvet('#bf9238', '#ecd392'),
  'furn:fabricTeal': velvet('#2c5f61', '#7fb0b0'),
  'furn:fabricNavy': velvet('#263249', '#7c8bab'),
  'furn:fabricBlush': velvet('#cfa398', '#f1d6cd'),
  'furn:leatherTan': std('#9c6538', { ...nrm('leather', 0.3, 0.7), roughness: 0.55 }),
  'furn:leatherBlack': std('#1a1a1b', { ...nrm('leather', 0.3, 0.7), roughness: 0.5 }),
  'furn:curtain': fabric('#d8d1c3', 'linen', 0.8, { side: THREE.DoubleSide }),
  'furn:sheer': std('#f5f2ec', { roughness: 1, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide }),
  'furn:blind': fabric('#e4dfd3', 'linen', 0.6, { side: THREE.DoubleSide }),
  'furn:rugGrey': std('#ffffff', { map: tx('furn-rug/color.jpg', 0.45, { srgb: true }), ...nrm('rug', 0.45, 1.2), roughness: 1 }),
  'furn:rugCharcoal': std('#6f6f72', { map: tx('furn-rug/color.jpg', 0.45, { srgb: true }), ...nrm('rug', 0.45, 1.2), roughness: 1 }),
  'furn:rugBeige': std('#c9b99d', { ...nrm('rug', 0.45, 1.4), roughness: 1 }),
  'furn:rugIvory': std('#e4ddce', { ...nrm('rug', 0.45, 1.4), roughness: 1 }),
  'furn:rugBlue': std('#566b82', { ...nrm('rug', 0.45, 1.4), roughness: 1 }),
  'furn:rugRust': std('#96573a', { ...nrm('rug', 0.45, 1.4), roughness: 1 }),
  'furn:jute': std('#b09768', { ...nrm('boucle', 0.3, 1.6), roughness: 1 }),
  'furn:rugFringe': std('#e8e1d1', { roughness: 1 }),
  // ---- stone & ceramic
  'furn:quartzWhite': std('#ffffff', { ...mapOf(quartzTex), roughness: 0.22, envMapIntensity: 0.9 }),
  'furn:granite': std('#ffffff', { ...mapOf(graniteTex), roughness: 0.16, metalness: 0.05, envMapIntensity: 1.0 }),
  'furn:marble': std('#ffffff', { ...mapOf(marbleTex), roughness: 0.18, envMapIntensity: 0.9 }),
  'furn:backsplash': std('#ffffff', { ...mapOf(subwayTex), roughness: 0.15, envMapIntensity: 0.9 }),
  'furn:ceramic': std('#fbfbf9', { roughness: 0.1, envMapIntensity: 1.0 }),
  'furn:ceramicMatte': std('#e2dbce', { roughness: 0.7 }),
  'furn:concrete': std('#a7a49d', { roughness: 0.92 }),
  'furn:kerb': std('#d3cec4', { roughness: 0.6 }),
  'furn:pebble': std('#ffffff', { ...mapOf(pebbleTex), roughness: 0.9 }),
  'furn:stone': std('#a09b90', { roughness: 0.8 }),
  // ---- metals, glass, plastics
  'furn:steel': metal('#b7babd', 0.36),
  'furn:steelDark': metal('#5a5e62', 0.42, 0.9),
  'furn:chrome': metal('#e2e5e8', 0.1),
  'furn:chromeSatin': metal('#c9ccd0', 0.3),
  'furn:alu': metal('#c6c9cc', 0.45),
  'furn:rim': metal('#c2c6ca', 0.28),
  'furn:black': metal('#19191b', 0.5, 0.6),
  'furn:brass': metal('#b18c48', 0.3),
  'furn:mirror': std('#c9cfd2', { roughness: 0.12, metalness: 1, envMapIntensity: 0.85 }),
  'furn:screen': std('#050607', { roughness: 0.1, metalness: 0.4, envMapIntensity: 1.2 }),
  'furn:glass': clear('#e3f0ee', 0.16),
  'furn:glassShelf': clear('#cfe5df', 0.32),
  'furn:glassware': clear('#eef5f5', 0.3),
  'furn:glassAmber': std('#6f4213', { roughness: 0.08, envMapIntensity: 1.2 }),
  'furn:glassGreen': std('#2a472b', { roughness: 0.08, envMapIntensity: 1.2 }),
  'furn:plasticBlack': std('#131415', { roughness: 0.55 }),
  'furn:plasticGrey': std('#888c90', { roughness: 0.5 }),
  'furn:plasticWhite': std('#f1f1ef', { roughness: 0.4 }),
  'furn:pvc': std('#dde0e2', { roughness: 0.5 }),
  'furn:rubber': std('#141414', { roughness: 0.92 }),
  // ---- lights (emissive; unlit shades stay plain)
  'furn:lightWarm': glow('#fff3e0', '#ffd9a6', 1.8),
  'furn:lightWarmDim': glow('#f3dfc0', '#ffc98a', 0.55),
  'furn:lightOpal': glow('#fff7ea', '#ffe3bd', 0.9, { roughness: 0.35 }),
  'furn:ledStrip': glow('#fff3e0', '#ffe0b5', 1.3),
  'furn:flame': glow('#ffb347', '#ff9a2e', 3),
  'furn:lampShade': std('#ede4d3', { roughness: 0.95, side: THREE.DoubleSide, emissive: new THREE.Color('#ffdcae'), emissiveIntensity: 0.12 }),
  // ---- plants
  'furn:leaf': leaf('#4a7a36'),
  'furn:leafDark': leaf('#2f5a30', 0.55, 0.08),
  'furn:leafLight': leaf('#779d45'),
  'furn:leafGloss': leaf('#366a30', 0.32, 0.08),
  'furn:leafGrass': leaf('#889c52'),
  'furn:leafCroton': leaf('#a9812c'),
  'furn:leafCore': std('#1f3a1e', { roughness: 1 }),
  'furn:cane': std('#8a9a52', { roughness: 0.55 }),
  'furn:stemGreen': leaf('#58773a', 0.7, 0.05),
  'furn:bark': std('#5b4939', { roughness: 1 }),
  'furn:soil': std('#35281f', { roughness: 1 }),
  'furn:flowerPink': leaf('#cc2f86', 0.7, 0.18),
  'furn:flowerMarigold': std('#f0981f', { roughness: 0.8 }),
  'furn:flowerRed': std('#ad1f29', { roughness: 0.8 }),
  'furn:terracotta': std('#a65e3d', { roughness: 0.86 }),
  'furn:potWhite': std('#ece8e0', { roughness: 0.5 }),
  'furn:potCharcoal': std('#2f3133', { roughness: 0.6 }),
  'furn:potBlue': std('#2d4c67', { roughness: 0.22 }),
  'furn:potSaucer': std('#8c5035', { roughness: 0.86 }),
  // ---- vehicles
  'furn:carPaintWhite': paint('#e8e9eb', 0.1),
  'furn:carPaintSilver': paint('#b2b7bb', 0.6),
  'furn:carPaintGrey': paint('#676d73', 0.55),
  'furn:carPaintBlack': paint('#141619', 0.4),
  'furn:carPaintRed': paint('#8b1a1e', 0.35),
  'furn:carPaintBlue': paint('#1e3861', 0.45),
  'furn:carGlass': std('#0a0d10', { roughness: 0.05, metalness: 0.6, envMapIntensity: 1.3 }),
  'furn:lightLens': std('#dfe6ec', { roughness: 0.12, metalness: 0.7, envMapIntensity: 1.3 }),
  'furn:lightRed': std('#8a0e11', { roughness: 0.18, envMapIntensity: 1.1 }),
  'furn:lightAmber': std('#d6861b', { roughness: 0.2 }),
  'furn:plate': std('#f2f2ee', { roughness: 0.5 }),
  // ---- roof-top services
  'furn:tankBlack': std('#111213', { roughness: 0.6 }),
  'furn:solarTube': std('#141829', { roughness: 0.15, metalness: 0.5 }),
  'furn:solarPanel': std('#ffffff', { ...mapOf(pvTex), roughness: 0.12, metalness: 0.3, envMapIntensity: 1.1 }),
  // ---- small objects
  'furn:paper': std('#f1eee5', { roughness: 0.9 }),
  'furn:book1': std('#7a3e34', { roughness: 0.8 }),
  'furn:book2': std('#2e4757', { roughness: 0.8 }),
  'furn:book3': std('#c8b69b', { roughness: 0.8 }),
  'furn:book4': std('#495c49', { roughness: 0.8 }),
  'furn:book5': std('#b6883d', { roughness: 0.8 }),
  'furn:book6': std('#e3ded3', { roughness: 0.8 }),
  'furn:carton': std('#ae8a5c', { roughness: 0.95 }),
  'furn:candle': std('#eee6d5', { roughness: 0.6 }),
  'furn:reed': std('#b7a078', { roughness: 0.9 }),
  'furn:reedHead': std('#d6c59e', { roughness: 1 }),
  'furn:fruitOrange': std('#de8829', { roughness: 0.6 }),
  'furn:fruitGreen': std('#8dac3c', { roughness: 0.55 }),
  'furn:fruitRed': std('#b0352a', { roughness: 0.5 }),
  'furn:coconut': std('#684829', { roughness: 1 }),
  'furn:artA': std('#c5714b', { roughness: 0.9 }),
  'furn:artB': std('#e1c79f', { roughness: 0.9 }),
  'furn:artC': std('#3e595a', { roughness: 0.9 }),
  'furn:artD': std('#89987a', { roughness: 0.9 }),
  'furn:artE': std('#2b2e35', { roughness: 0.9 }),
  'furn:artGold': metal('#c7a04a', 0.45, 0.7),
});

for (const k of ['furn:glass', 'furn:glassShelf', 'furn:glassware', 'furn:sheer', 'furn:lightWarm', 'furn:lightWarmDim', 'furn:ledStrip', 'furn:flame', 'furn:rugFringe']) NO_SHADOW.add(k);
