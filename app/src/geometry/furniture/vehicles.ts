// Vehicles for the parking: cars (hatchback / compact SUV / sedan) lofted through cross-sections with wheel arches, flush glazing,
// alloy wheels, lamps, mirrors and plain number plates; plus a scooter and a motorcycle.
// Vehicle frame used below: X = across, Y = up, Z = forward (nose at +Z). The item's BACK (+y) is the tail.
import * as THREE from 'three';
import { Kit, cushionGeo, str } from './kit';

/** Side-view description of a body style. `top` / `bottom` are (u, height in m) with u = 0 at the tail and 1 at the nose. */
interface CarSpec {
  H: number; cl: number; wr: number; fo: number; ro: number;
  top: [number, number][]; bottom: [number, number][];
  belt: [number, number];          // belt-line height at the tail / at the nose end of the cabin
  side: [number, number];          // side glazing from u to u
  pillars: number[];               // u of the B (and C) pillars inside the side glazing
  rear: [number, number];          // rear screen from u to u (on the upper surface)
  screen: [number, number];        // windscreen from u to u
  doors: number[];                 // shut lines (u)
  cladding?: boolean; rails?: boolean;
}
const SPECS: Record<string, CarSpec> = {
  hatch: {
    H: 1.5, cl: 0.17, wr: 0.295, fo: 0.74, ro: 0.6,
    top: [[0, 0.6], [0.008, 0.8], [0.03, 0.97], [0.115, 1.43], [0.17, 1.485], [0.45, 1.5], [0.615, 1.46], [0.785, 0.98], [0.91, 0.87], [0.975, 0.73], [1, 0.56]],
    bottom: [[0, 0.36], [0.03, 0.24], [0.07, 0.17], [0.93, 0.17], [0.975, 0.22], [1, 0.34]],
    belt: [0.97, 0.93], side: [0.125, 0.765], pillars: [0.43], rear: [0.04, 0.108], screen: [0.628, 0.772], doors: [0.2, 0.43, 0.7],
  },
  suv: {
    H: 1.62, cl: 0.2, wr: 0.335, fo: 0.8, ro: 0.68,
    top: [[0, 0.72], [0.008, 0.95], [0.025, 1.1], [0.08, 1.55], [0.14, 1.61], [0.45, 1.62], [0.6, 1.585], [0.745, 1.11], [0.9, 1.0], [0.97, 0.88], [1, 0.66]],
    bottom: [[0, 0.44], [0.03, 0.3], [0.07, 0.2], [0.93, 0.2], [0.975, 0.28], [1, 0.42]],
    belt: [1.08, 1.05], side: [0.095, 0.728], pillars: [0.42, 0.215], rear: [0.034, 0.076], screen: [0.612, 0.734], doors: [0.21, 0.42, 0.69],
    cladding: true, rails: true,
  },
  sedan: {
    H: 1.46, cl: 0.16, wr: 0.3, fo: 0.86, ro: 0.98,
    top: [[0, 0.62], [0.008, 0.86], [0.03, 0.94], [0.13, 0.955], [0.27, 1.4], [0.34, 1.45], [0.5, 1.46], [0.6, 1.42], [0.755, 0.96], [0.9, 0.86], [0.975, 0.72], [1, 0.56]],
    bottom: [[0, 0.36], [0.03, 0.24], [0.07, 0.16], [0.93, 0.16], [0.975, 0.21], [1, 0.33]],
    belt: [0.94, 0.9], side: [0.2, 0.735], pillars: [0.45], rear: [0.145, 0.258], screen: [0.612, 0.742], doors: [0.25, 0.45, 0.68],
  },
};

type Emit = (mat: string, g: THREE.BufferGeometry) => void;

function warp(g: THREE.BufferGeometry, f: (p: THREE.Vector3) => void) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); f(p); pos.setXYZ(i, p.x, p.y, p.z); }
  g.computeVertexNormals();
  return g;
}

/** monotone cubic (Fritsch–Carlson) through (x, y) knots */
function curve(pts: [number, number][]) {
  const n = pts.length, d: number[] = [], m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x: number) => {
    let i = 0; while (i < n - 2 && x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = Math.min(1, Math.max(0, (x - pts[i][0]) / h)), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

function wheel(emit: Emit, x: number, y: number, z: number, r: number, tw: number, outer: 1 | -1, spokes = 5) {
  const ri = r * 0.64;
  const tx = (g: THREE.BufferGeometry) => { g.rotateZ(-Math.PI / 2); if (outer < 0) g.rotateY(Math.PI); g.translate(x, y, z); return g; };
  // lathe axis = Y → rotated onto X; profile [radius, along-axle]
  const tyre = new THREE.LatheGeometry([[ri, -tw / 2], [r - 0.035, -tw / 2], [r - 0.008, -tw / 2 + 0.02], [r, -tw / 2 + 0.045], [r, tw / 2 - 0.045], [r - 0.008, tw / 2 - 0.02], [r - 0.035, tw / 2], [ri, tw / 2]].map(([a, b]) => new THREE.Vector2(a, b)), 28);
  emit('furn:rubber', tx(tyre));
  const lip = new THREE.LatheGeometry([[ri + 0.004, tw / 2 - 0.07], [ri + 0.006, tw / 2 - 0.004], [ri - 0.012, tw / 2 + 0.002], [ri - 0.03, tw / 2 - 0.02], [ri - 0.03, tw / 2 - 0.07]].map(([a, b]) => new THREE.Vector2(a, b)), 28);
  emit('furn:rim', tx(lip));
  const back = new THREE.CylinderGeometry(ri, ri, 0.01, 24); back.translate(0, tw / 2 - 0.075, 0);
  emit('furn:shadow', tx(back));
  const hub = new THREE.CylinderGeometry(r * 0.17, r * 0.2, 0.03, 16); hub.translate(0, tw / 2 - 0.03, 0);
  emit('furn:rim', tx(hub));
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    for (const off of [-0.13, 0.13]) {
      const sp = new THREE.BoxGeometry(ri - r * 0.12, 0.018, r * 0.075);
      sp.translate(r * 0.12 + (ri - r * 0.12) / 2 - 0.01, tw / 2 - 0.04, 0);
      sp.rotateY(a + off);
      emit('furn:rim', tx(sp));
    }
  }
}

const RING = 15; // points of the half cross-section (bottom centre → roof centre)

/** Car: a body lofted through ~70 cross-sections (side profile, plan taper, tumblehome, wheel arches cut into the sections), with the
 *  glazing, lamps and cladding picked out as regions of the same surface. Long axis = larger footprint side, TAIL at the item's back (+y).
 *  variant 'hatch' | 'suv' | 'sedan'; color = paint name (white, silver, grey, black, red, blue) or a material key. */
export function car(k: Kit) {
  const it = k.item;
  const along = k.D >= k.W;
  const L = Math.max(k.W, k.D), Wd = Math.min(k.W, k.D);
  const variant = str(it.variant, L > 4.25 ? 'sedan' : 'hatch');
  const S = SPECS[variant] ?? SPECS.hatch;
  const c = str(it.color, 'white');
  const paint = c.startsWith('furn:') ? c : `furn:carPaint${c[0].toUpperCase()}${c.slice(1)}`;
  const emit: Emit = (m, g) => { if (!along) g.rotateY(Math.PI / 2); k.add(m, g); };
  const HW = Wd / 2, F = L / 2, R = -L / 2;
  const { cl, wr } = S;
  const zf = F - S.fo, zr = R + S.ro, ra = wr + 0.06;
  const topC = curve(S.top), botC = curve(S.bottom);
  const U = (z: number) => (z - R) / L;
  const arch = (z: number) => { let y = 0; for (const zw of [zf, zr]) { const dz = Math.abs(z - zw); if (dz < ra) y = Math.max(y, wr + Math.sqrt(ra * ra - dz * dz)); } return y; };
  const plan = (u: number) => { const s = Math.abs(2 * u - 1); return 1 - 0.05 * s * s - 0.3 * Math.pow(Math.max(0, (s - 0.8) / 0.2), 2.2); };

  /** half cross-section at u: RING points [x, y] from the bottom centre round the side to the roof centre */
  const ring = (u: number): [number, number][] => {
    const z = R + u * L;
    const top = topC(u), b = Math.max(botC(u), arch(z));
    const belt = Math.max(b + 0.1, Math.min(S.belt[0] + (S.belt[1] - S.belt[0]) * u, top - 0.035));
    const cab = top - belt, g = Math.min(1, Math.max(0, (cab - 0.05) / 0.25));
    const hb = HW * plan(u) - 0.01, hs = hb - 0.015;
    const hr = hb - 0.02 - 0.3 * cab, cr = 0.02 + 0.075 * g, crown = 0.01 + 0.012 * g;
    const h = belt - b;
    return [
      [0, b], [Math.max(0.02, hs - 0.16), b], [hs - 0.045, b + Math.min(0.012, h * 0.05)], [hs, b + Math.min(0.065, h * 0.2)],
      [hb + 0.004, b + h * 0.5], [hb + 0.01, b + h * 0.8], [hb + 0.002, b + h * 0.95], [hb - 0.012, belt],
      [hb - 0.022 - 0.012 * g, belt + 0.004 + 0.016 * g], [hr + 0.028, top - cr], [hr, top - cr * 0.45], [hr - cr * 0.55, top - cr * 0.1],
      [Math.max(0.03, hr - cr * 1.1 - 0.02), top], [Math.max(0.02, hr * 0.5), top + crown], [0, top + crown * 1.25],
    ];
  };

  // ---- stations: even spacing + every feature edge (profile knots, glazing, pillars, lamps, wheel-arch samples)
  const us = new Set<number>();
  const add = (u: number) => { if (u >= 0 && u <= 1) us.add(Math.round(u * 1e5) / 1e5); };
  for (let i = 0; i <= 44; i++) add(i / 44);
  for (const p of [...S.top, ...S.bottom]) add(p[0]);
  const pw = 0.045 / L; // half width of a pillar
  for (const u of [...S.side, ...S.rear, ...S.screen, 0.004, 0.06, 0.93, 0.975, 0.996]) add(u);
  for (const u of S.pillars) { add(u - pw); add(u + pw); }
  const dxa = Math.sqrt(ra * ra - (cl - wr) * (cl - wr));
  for (const zw of [zf, zr]) { add(U(zw - dxa)); add(U(zw + dxa)); for (let i = 0; i <= 12; i++) add(U(zw + ra * Math.cos((i / 12) * Math.PI))); }
  const ul = [...us].sort((a, b) => a - b);
  const NS = ul.length, NR = 2 * RING - 2;
  const P = new Float32Array(NS * NR * 3);
  ul.forEach((u, i) => {
    const r = ring(u), z = R + u * L;
    for (let j = 0; j < NR; j++) { const q = j < RING ? r[j] : r[NR - j]; P.set([j < RING ? q[0] : -q[0], q[1], z], (i * NR + j) * 3); }
  });
  // smooth normals of the whole skin (so glass / lamps / paint share them across their borders)
  const idx: number[] = [];
  for (let i = 0; i < NS - 1; i++) for (let j = 0; j < NR; j++) { const a = i * NR + j, b = i * NR + ((j + 1) % NR), c2 = a + NR, d = b + NR; idx.push(a, c2, d, a, d, b); }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.BufferAttribute(P, 3)); skin.setIndex(idx); skin.computeVertexNormals();
  const Nn = skin.getAttribute('normal') as THREE.BufferAttribute;
  const flip = Nn.getY(Math.floor(NS / 2) * NR + RING - 1) < 0; // roof centre must face up
  const out = new Map<string, { p: number[]; n: number[] }>();
  const tri = (m: string, a: number, b: number, c2: number) => {
    let o = out.get(m); if (!o) { o = { p: [], n: [] }; out.set(m, o); }
    for (const v of flip ? [a, c2, b] : [a, b, c2]) { o.p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); const s = flip ? -1 : 1; o.n.push(Nn.getX(v) * s, Nn.getY(v) * s, Nn.getZ(v) * s); }
  };
  const inR = (u0: number, u1: number, r: [number, number]) => u0 >= r[0] - 1e-4 && u1 <= r[1] + 1e-4;
  const matOf = (u0: number, u1: number, jc: number): string => { // jc = cell index on the half ring (0 … RING-2)
    const z0 = R + u0 * L, z1 = R + u1 * L, inArch = arch((z0 + z1) / 2) > botC((u0 + u1) / 2);
    if (jc <= 1) return 'furn:shadow';
    if (jc === 2) return S.cladding || inArch ? 'furn:plasticBlack' : paint;
    if (jc === 3 && S.cladding && inArch) return 'furn:plasticBlack';
    if ((jc === 6 || jc === 7) && u0 >= 0.93 - 1e-4 && u1 <= 0.996 + 1e-4) return 'furn:lightLens';
    if (jc >= 12 && u0 >= 0.975 - 1e-4 && u1 <= 0.996 + 1e-4) return 'furn:plasticBlack'; // grille strip between the lamps
    if ((jc === 6 || jc === 7 || (variant === 'hatch' && jc === 5)) && u0 >= 0.004 - 1e-4 && u1 <= 0.06 + 1e-4) return 'furn:lightRed';
    if (jc === 8 && inR(u0, u1, S.side) && !S.pillars.some((p) => u0 >= p - pw - 1e-4 && u1 <= p + pw + 1e-4)) return 'furn:carGlass';
    if (jc >= 12 && (inR(u0, u1, S.screen) || inR(u0, u1, S.rear))) return 'furn:carGlass';
    return paint;
  };
  for (let i = 0; i < NS - 1; i++) for (let j = 0; j < NR; j++) {
    const jc = j < RING - 1 ? j : NR - 1 - j;
    const m = matOf(ul[i], ul[i + 1], jc);
    const a = i * NR + j, b = i * NR + ((j + 1) % NR), c2 = a + NR, d = b + NR;
    tri(m, a, c2, d); tri(m, a, d, b);
  }
  for (const [m, o] of out) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
    emit(m, g);
  }
  // end caps (bumper faces)
  for (const [i, nz] of [[0, -1], [NS - 1, 1]] as const) {
    const ys: number[] = []; for (let j = 0; j < NR; j++) ys.push(P[(i * NR + j) * 3 + 1]);
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2, z = P[i * NR * 3 + 2];
    const cp: number[] = [];
    for (let j = 0; j < NR; j++) {
      const a = (i * NR + j) * 3, b = (i * NR + ((j + 1) % NR)) * 3;
      const t = nz > 0 === (P[a] * (P[b + 1] - cy) - P[b] * (P[a + 1] - cy) > 0) ? [a, b] : [b, a];
      cp.push(0, cy, z, P[t[0]], P[t[0] + 1], P[t[0] + 2], P[t[1]], P[t[1] + 1], P[t[1] + 2]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); g.computeVertexNormals();
    emit(paint, g);
  }

  // ---- details riding on the skin
  const sideAt = (u: number, j: number) => ring(u)[j];
  const beltAt = (u: number) => ring(u)[7];
  const box = (m: string, sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); emit(m, g); };
  for (const s of [-1, 1]) {
    // door shut lines: thin dark ribbons following the section from the sill to the belt
    for (const u of S.doors) {
      const r = ring(u), z = R + u * L, pp: number[] = [];
      for (let j = 3; j < 7; j++) { const a = r[j], b = r[j + 1]; const q = (p: [number, number], dz: number) => [s * (p[0] + 0.0015), p[1], z + dz];
        pp.push(...q(a, -0.003), ...q(a, 0.003), ...q(b, 0.003), ...q(a, -0.003), ...q(b, 0.003), ...q(b, -0.003)); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
      const nn: number[] = []; for (let q = 0; q < pp.length / 3; q++) nn.push(s, 0, 0); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
      emit('furn:shadow', g);
    }
    // door handles (rear edge of each door) and mirrors
    for (let q = 0; q + 1 < S.doors.length; q++) {
      const u = S.doors[q] + 0.035, b = sideAt(u, 5);
      const h = cushionGeo(0.026, 0.16, 0.03, { re: 0.012, rc: 0.013, k: 2, m: 2 }); h.translate(s * (b[0] + 0.006), beltAt(u)[1] - 0.1, R + u * L);
      emit(paint, h);
    }
    const um = S.doors[S.doors.length - 1] - 0.012, bm = beltAt(um);
    const mg = cushionGeo(0.1, 0.2, 0.125, { re: 0.045, rc: 0.045, k: 3, m: 3 }); mg.translate(s * (bm[0] + 0.1), bm[1] + 0.07, R + um * L);
    emit(paint, mg);
    box('furn:plasticBlack', 0.1, 0.03, 0.06, s * (bm[0] + 0.03), bm[1] + 0.035, R + um * L);
    const glass = new THREE.BoxGeometry(0.004, 0.09, 0.15); glass.translate(s * (bm[0] + 0.1), bm[1] + 0.07, R + um * L - 0.063); glass.rotateY(0); emit('furn:mirror', glass);
    // fog lamps / reflectors
    const fog = new THREE.CylinderGeometry(0.04, 0.04, 0.02, 14); fog.rotateX(Math.PI / 2); fog.translate(s * HW * 0.52, botC(1) + 0.04, F - 0.012); emit('furn:lightLens', fog);
    box('furn:lightRed', 0.16, 0.03, 0.012, s * HW * 0.5, botC(0) + 0.05, R + 0.004);
    if (S.rails) {
      const r0 = ring(0.3), x = r0[12][0] - 0.02, y = r0[12][1];
      const rail = new THREE.CapsuleGeometry(0.016, L * 0.4, 4, 8); rail.rotateX(Math.PI / 2); rail.translate(s * x, y + 0.045, R + 0.36 * L); emit('furn:plasticBlack', rail);
      for (const u of [0.18, 0.54]) box('furn:plasticBlack', 0.03, 0.05, 0.07, s * x, y + 0.02, R + u * L);
    }
  }
  // number plates, intake, rear garnish, antenna
  const yF = (botC(1) + topC(1)) / 2, yR = (botC(0) + topC(0)) / 2;
  box('furn:plate', 0.46, 0.11, 0.012, 0, yF, F + 0.004);
  box('furn:plate', 0.46, 0.11, 0.012, 0, yR + 0.01, R - 0.004);
  box('furn:plasticBlack', Wd * 0.5, 0.075, 0.05, 0, botC(0.985) + 0.012, R + 0.985 * L - 0.01);
  { const u = S.rear[1] + 0.07, fin = cushionGeo(0.05, 0.16, 0.05, { re: 0.02, rc: 0.02, k: 2, m: 2 }); fin.translate(0, topC(u) + 0.035, R + u * L); emit('furn:plasticBlack', fin); }
  // wheels
  const tw = 0.2;
  for (const s of [-1, 1] as const) for (const z of [zf, zr]) wheel(emit, s * (HW * plan(U(z)) - tw / 2 - 0.022), wr, z, wr, tw, s);

  const beltH = S.belt[0], z0 = R + S.rear[0] * L, z1 = R + S.screen[1] * L;
  if (along) { k.solid(0, 0, 0, Wd - 0.12, L - 0.16, beltH); k.solid(0, -(z0 + z1) / 2, beltH, Wd - 0.28, z1 - z0 - 0.3, S.H - beltH - 0.06); }
  else { k.solid(0, 0, 0, L - 0.16, Wd - 0.12, beltH); k.solid(0, 0, beltH, z1 - z0 - 0.3, Wd - 0.28, S.H - beltH - 0.06); }
}

/** helper for the two-wheelers: everything is authored in (X across, Y up, Z forward) and rotated if the footprint is wider than deep */
function twoWheelEmit(k: Kit): { emit: Emit; along: boolean; L: number } {
  const along = k.D >= k.W;
  return { along, L: Math.max(k.W, k.D), emit: (m, g) => { if (!along) g.rotateY(Math.PI / 2); k.add(m, g); } };
}
const P = (pts: [number, number, number][], r: number, radial = 6, tubular?: number) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.5), tubular ?? pts.length * 5, r, radial, false);
const B = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); return g; };
const C = (sx: number, sy: number, sz: number, x: number, y: number, z: number, o: { re?: number; rc?: number; crown?: number } = {}) => { const g = cushionGeo(sx, sz, sy, { k: 3, m: 3, ...o }); g.translate(x, y, z); return g; };

/** Family scooter. Tail at +y. color = paint. */
export function scooter(k: Kit) {
  const { emit, along } = twoWheelEmit(k);
  const c = str(k.item.color, 'grey');
  const paint = c.startsWith('furn:') ? c : `furn:carPaint${c[0].toUpperCase()}${c.slice(1)}`;
  const zf = 0.64, zr = -0.6, wr = 0.215;
  for (const z of [zf, zr]) { wheel(emit, 0.0, wr, z, wr, 0.1, 1, 5); const cap = new THREE.CylinderGeometry(wr * 0.62, wr * 0.62, 0.012, 20); cap.rotateZ(Math.PI / 2); cap.translate(-0.05, wr, z); emit('furn:rim', cap); }
  // floorboard, apron, front fender
  emit(paint, C(0.36, 0.07, 0.5, 0, 0.3, 0.17, { re: 0.03, rc: 0.08 }));
  emit('furn:plasticBlack', B(0.3, 0.008, 0.4, 0, 0.339, 0.17));
  const apron = cushionGeo(0.42, 0.66, 0.09, { re: 0.04, rc: 0.12, crown: 0.03, k: 3, m: 3 }); apron.rotateX(Math.PI / 2 - 0.28); apron.translate(0, 0.62, 0.47);
  emit(paint, apron);
  const fender = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55); fender.scale(0.085, 0.27, 0.3); fender.translate(0, wr + 0.03, zf);
  emit(paint, fender);
  for (const s of [-1, 1]) emit('furn:steel', P([[s * 0.07, wr, zf], [s * 0.07, 0.52, zf - 0.1], [s * 0.05, 0.8, zf - 0.2]], 0.016, 6, 8));
  // handlebar cowl, headlamp, bars, mirrors
  emit(paint, C(0.3, 0.17, 0.26, 0, 1.0, 0.4, { re: 0.07, rc: 0.1, crown: 0.02 }));
  const lamp = new THREE.SphereGeometry(0.075, 14, 10); lamp.scale(1.25, 0.8, 0.5); lamp.translate(0, 0.99, 0.525); emit('furn:lightLens', lamp);
  emit('furn:plasticBlack', P([[-0.34, 1.03, 0.33], [-0.15, 1.05, 0.38], [0.15, 1.05, 0.38], [0.34, 1.03, 0.33]], 0.016, 6, 12));
  for (const s of [-1, 1]) {
    emit('furn:steel', P([[s * 0.24, 1.05, 0.36], [s * 0.27, 1.2, 0.34], [s * 0.3, 1.27, 0.33]], 0.006, 5, 6));
    const mr = new THREE.SphereGeometry(0.055, 12, 8); mr.scale(1.2, 0.85, 0.25); mr.translate(s * 0.31, 1.3, 0.33); emit('furn:plasticBlack', mr);
    const ind = new THREE.SphereGeometry(0.03, 8, 6); ind.scale(1.3, 0.8, 0.6); ind.translate(s * 0.15, 0.74, 0.56); emit('furn:lightAmber', ind);
  }
  // body under the seat, seat, tail
  emit(paint, C(0.42, 0.4, 0.92, 0, 0.5, -0.42, { re: 0.16, rc: 0.2, crown: 0.02 }));
  emit('furn:leatherBlack', C(0.33, 0.1, 0.74, 0, 0.75, -0.36, { re: 0.045, rc: 0.14, crown: 0.02 }));
  emit('furn:steel', P([[-0.16, 0.74, -0.62], [-0.17, 0.8, -0.82], [0, 0.81, -0.9], [0.17, 0.8, -0.82], [0.16, 0.74, -0.62]], 0.011, 6, 16));
  emit('furn:lightRed', C(0.2, 0.08, 0.05, 0, 0.62, -0.885, { re: 0.02, rc: 0.03 }));
  emit('furn:plate', B(0.2, 0.13, 0.008, 0, 0.47, -0.89));
  const muf = new THREE.CapsuleGeometry(0.05, 0.36, 4, 10); muf.rotateX(Math.PI / 2 - 0.12); muf.translate(0.2, 0.3, -0.55); emit('furn:steelDark', muf);
  emit('furn:plasticBlack', B(0.26, 0.012, 0.3, 0, wr + 0.22, zr - 0.02)); // inner rear guard
  emit('furn:steel', P([[-0.14, 0.26, -0.1], [-0.2, 0.12, -0.2], [-0.22, 0.01, -0.24]], 0.009, 5, 6)); // side stand
  if (along) k.solid(0, 0.02, 0, 0.5, 1.75, 1.0); else k.solid(0.02, 0, 0, 1.75, 0.5, 1.0);
}

/** Commuter motorcycle. Tail at +y. */
export function motorcycle(k: Kit) {
  const { emit, along } = twoWheelEmit(k);
  const c = str(k.item.color, 'black');
  const paint = c.startsWith('furn:') ? c : `furn:carPaint${c[0].toUpperCase()}${c.slice(1)}`;
  const zf = 0.7, zr = -0.64, wr = 0.305;
  for (const z of [zf, zr]) {
    wheel(emit, -0.045, wr, z, wr, 0.09, 1, 6);
    const disc = new THREE.CylinderGeometry(wr * 0.45, wr * 0.45, 0.006, 20); disc.rotateZ(Math.PI / 2); disc.translate(-0.06, wr, z); emit('furn:steel', disc);
  }
  const fenderArc = (z: number, a0: number, arc: number, r: number) => { const g = new THREE.TorusGeometry(r, 0.03, 6, 14, arc); g.scale(1, 1, 2.1); g.rotateZ(a0); g.rotateY(-Math.PI / 2); g.translate(0, wr, z); return g; };
  emit(paint, fenderArc(zf, 0.5, 1.9, wr + 0.04));
  emit(paint, fenderArc(zr, 1.2, 1.7, wr + 0.05));
  // fork, headlamp, bars
  for (const s of [-1, 1]) {
    emit('furn:steel', P([[s * 0.085, wr, zf], [s * 0.085, 0.66, zf - 0.13], [s * 0.085, 1.0, zf - 0.27]], 0.019, 6, 8));
    emit('furn:steel', P([[s * 0.2, 1.06, 0.36], [s * 0.24, 1.2, 0.33], [s * 0.27, 1.26, 0.32]], 0.006, 5, 6));
    const mr = new THREE.SphereGeometry(0.05, 12, 8); mr.scale(1.2, 0.85, 0.25); mr.translate(s * 0.28, 1.29, 0.32); emit('furn:plasticBlack', mr);
    const ind = new THREE.SphereGeometry(0.025, 8, 6); ind.translate(s * 0.15, 0.9, zf - 0.2); emit('furn:lightAmber', ind);
    const ind2 = new THREE.SphereGeometry(0.025, 8, 6); ind2.translate(s * 0.14, 0.78, -0.86); emit('furn:lightAmber', ind2);
    emit('furn:steel', P([[s * 0.13, 0.76, -0.42], [s * 0.14, 0.55, -0.55], [s * 0.13, wr + 0.02, zr]], 0.02, 6, 8)); // rear shocks
    emit('furn:steelDark', P([[s * 0.1, 0.36, -0.08], [s * 0.12, wr, zr]], 0.022, 6, 4)); // swing arm
    emit('furn:plasticBlack', B(0.1, 0.02, 0.05, s * 0.2, 0.33, -0.05)); // foot pegs
  }
  emit('furn:steel', B(0.24, 0.04, 0.06, 0, 1.0, zf - 0.27));
  const lamp = new THREE.SphereGeometry(0.09, 16, 12); lamp.scale(1, 1, 0.75); lamp.translate(0, 0.93, zf - 0.17); emit('furn:steelDark', lamp);
  const lens = new THREE.CylinderGeometry(0.08, 0.08, 0.02, 20); lens.rotateX(Math.PI / 2); lens.translate(0, 0.93, zf - 0.105); emit('furn:lightLens', lens);
  emit('furn:steel', P([[-0.36, 1.06, 0.3], [-0.2, 1.08, 0.37], [0, 1.04, 0.41], [0.2, 1.08, 0.37], [0.36, 1.06, 0.3]], 0.013, 6, 16));
  for (const s of [-1, 1]) { const grip = new THREE.CapsuleGeometry(0.019, 0.09, 3, 8); grip.rotateZ(Math.PI / 2); grip.rotateY(s * 0.4); grip.translate(s * 0.34, 1.062, 0.305); emit('furn:plasticBlack', grip); }
  const pod = new THREE.CylinderGeometry(0.055, 0.05, 0.05, 14); pod.rotateX(-0.9); pod.translate(0, 1.05, 0.44); emit('furn:plasticBlack', pod);
  // frame
  emit('furn:steelDark', P([[0, 0.98, 0.4], [0, 0.62, 0.32], [0, 0.3, 0.18], [0, 0.27, -0.12]], 0.02, 6, 12));
  emit('furn:steelDark', P([[0, 0.95, 0.38], [0, 0.82, 0.0], [0, 0.76, -0.4], [0, 0.8, -0.82]], 0.02, 6, 14));
  // tank, seat, side panels
  const tank = new THREE.SphereGeometry(1, 18, 14); tank.scale(0.16, 0.14, 0.29); tank.translate(0, 0.9, 0.1);
  warp(tank, (p) => { if (p.z < 0.1) p.x *= 1 - 0.25 * Math.min(1, (0.1 - p.z) / 0.3); if (p.y < 0.9) p.y = 0.9 - (0.9 - p.y) * 0.75; });
  emit(paint, tank);
  emit('furn:chromeSatin', (() => { const g = new THREE.CylinderGeometry(0.035, 0.035, 0.012, 14); g.translate(0, 1.042, 0.14); return g; })());
  emit('furn:leatherBlack', C(0.3, 0.1, 0.42, 0, 0.86, -0.3, { re: 0.045, rc: 0.1, crown: 0.015 }));
  emit('furn:leatherBlack', C(0.27, 0.1, 0.34, 0, 0.9, -0.64, { re: 0.045, rc: 0.1, crown: 0.015 }));
  for (const s of [-1, 1]) emit(paint, C(0.03, 0.2, 0.34, s * 0.14, 0.66, -0.28, { re: 0.012, rc: 0.07 }));
  emit(paint, C(0.2, 0.1, 0.3, 0, 0.82, -0.82, { re: 0.04, rc: 0.08 }));
  emit('furn:lightRed', C(0.12, 0.07, 0.04, 0, 0.82, -0.975, { re: 0.015, rc: 0.02 }));
  emit('furn:plate', B(0.2, 0.13, 0.008, 0, 0.66, -0.99));
  emit('furn:plate', B(0.2, 0.09, 0.008, 0, 0.74, zf + 0.02));
  emit('furn:steel', P([[-0.12, 0.84, -0.62], [-0.15, 0.94, -0.84], [0, 0.96, -0.92], [0.15, 0.94, -0.84], [0.12, 0.84, -0.62]], 0.01, 6, 16));
  // engine: crankcase, finned cylinder, covers, exhaust, chain guard
  emit('furn:steelDark', C(0.26, 0.24, 0.38, 0, 0.4, 0.06, { re: 0.06, rc: 0.08 }));
  for (let i = 0; i < 7; i++) { const f = new THREE.BoxGeometry(0.2, 0.012, 0.19); f.translate(0, 0, 0); f.rotateX(-0.35); f.translate(0, 0.54 + i * 0.026, 0.16 + i * 0.0095); emit('furn:alu', f); }
  emit('furn:steelDark', C(0.17, 0.07, 0.16, 0, 0.745, 0.225, { re: 0.03, rc: 0.04 }));
  for (const s of [-1, 1]) { const cv = new THREE.CylinderGeometry(0.1, 0.11, 0.03, 18); cv.rotateZ(Math.PI / 2); cv.translate(s * 0.14, 0.38, 0.03); emit('furn:alu', cv); }
  emit('furn:chrome', P([[0.06, 0.6, 0.3], [0.1, 0.42, 0.34], [0.15, 0.26, 0.22], [0.17, 0.25, -0.1], [0.18, 0.3, -0.35]], 0.021, 8, 20));
  const muf = new THREE.CapsuleGeometry(0.052, 0.5, 4, 12); muf.rotateX(Math.PI / 2 - 0.1); muf.translate(0.19, 0.34, -0.62); emit('furn:chrome', muf);
  emit('furn:plasticBlack', B(0.02, 0.07, 0.5, -0.11, 0.4, -0.36));
  emit('furn:steel', P([[-0.1, 0.3, 0.0], [-0.2, 0.14, -0.12], [-0.24, 0.01, -0.16]], 0.01, 5, 6)); // side stand
  if (along) k.solid(0, 0.03, 0, 0.5, 1.9, 1.05); else k.solid(0.03, 0, 0, 1.9, 0.5, 1.05);
}

export const vehicleBuilders = { car, scooter, motorcycle };
