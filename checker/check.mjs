#!/usr/bin/env node
// Accuracy checker for the Shyam Residence 3D data (see SPEC.md).
// Usage: node checker/check.mjs [--data <dir>] [--out <file>] [--fails] [--quiet]
//   --data   folder with ground/first/second/terrace.json (default: data)
//   --out    output JSON (default: <data>/checks.json)
//   --fails  print only failed / warning rows
// Exit code 1 if any HARD check fails. Severity: hard (counts), warn (flagged, not counted), info.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const DATA = path.resolve(process.cwd(), opt('--data', path.join(ROOT, 'data')));
const OUT = path.resolve(process.cwd(), opt('--out', path.join(DATA, 'checks.json')));
const ONLY_FAILS = args.includes('--fails');
const QUIET = args.includes('--quiet');

const TOL = 0.01;          // ±1 %
const ABS_MIN = 0.25;      // never demand better than 1/4" on small values
const OUTLINE = { x: 413, y: 475 };
const FLOORS = [
  { id: 'ground', page: 1, elevation: 0, height: 120, builtUp: 533, fullOutline: false },
  { id: 'first', page: 2, elevation: 120, height: 132, builtUp: 1162, fullOutline: true },
  { id: 'second', page: 3, elevation: 252, height: 120, builtUp: 1160, fullOutline: true },
  { id: 'terrace', page: 4, elevation: 372, height: 120, builtUp: 529, fullOutline: false },
];
const WALL_T = { external: 6, internal: 4 };
const NOT_BUILT = new Set(['parking', 'terrace', 'grass']);    // room floor types excluded from built-up area
const ENCLOSING = new Set(['external', 'internal']);           // wall kinds that enclose built-up space

const EXP_OPEN = JSON.parse(fs.readFileSync(path.join(HERE, 'expected_openings.json'), 'utf8'));
const EXP_ROOMS = JSON.parse(fs.readFileSync(path.join(HERE, 'expected_rooms.json'), 'utf8'));

// ---------- formatting ----------
const r1 = (v) => Math.round(v * 10) / 10;
function ftin(v) {
  if (v == null || !Number.isFinite(v)) return String(v);
  const s = v < 0 ? '-' : ''; const a = Math.abs(v);
  let ft = Math.floor(a / 12), inch = r1(a - ft * 12);
  if (inch >= 12) { ft += 1; inch = r1(inch - 12); }
  return `${s}${ft}'-${inch}" (${r1(v)}")`;
}
const sqft = (v) => `${r1(v)} sqft`;
const items = [];
function add(floor, kind, name, expected, actual, errorPct, pass, note = '', severity = 'hard') {
  items.push({ floor, kind, name, expected: String(expected), actual: String(actual),
    errorPct: errorPct == null || !Number.isFinite(errorPct) ? null : Math.round(errorPct * 1000) / 1000,
    pass: !!pass, severity, note });
}
const errPct = (exp, act) => (exp === 0 ? (Math.abs(act) < 1e-9 ? 0 : 100) : (Math.abs(act - exp) / Math.abs(exp)) * 100);
const within = (exp, act, rel = TOL, absMin = ABS_MIN) => Math.abs(act - exp) <= Math.max(Math.abs(exp) * rel, absMin);

// ---------- geometry ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]);
function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, d: y1 - y0 };
}
function signedArea(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
// oriented rectangle of a wall; ext = extension beyond each end, shrink = inset on all sides
function wallRect(w, ext = 0, shrink = 0) {
  const d = sub(w.b, w.a), L = len(d); if (!L) return null;
  const u = [d[0] / L, d[1] / L], n = [-u[1], u[0]];
  const h = w.t / 2 - shrink, e = ext - shrink;
  if (h <= 0 || L + 2 * e <= 0) return null;
  const A = [w.a[0] - u[0] * e, w.a[1] - u[1] * e], B = [w.b[0] + u[0] * e, w.b[1] + u[1] * e];
  return [[A[0] + n[0] * h, A[1] + n[1] * h], [A[0] - n[0] * h, A[1] - n[1] * h], [B[0] - n[0] * h, B[1] - n[1] * h], [B[0] + n[0] * h, B[1] + n[1] * h]];
}
// Sutherland–Hodgman: clip subject polygon by convex polygon; returns area of intersection
function clipArea(subject, clip) {
  if (signedArea(clip) < 0) clip = [...clip].reverse();
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const A = clip[i], B = clip[(i + 1) % clip.length];
    const inside = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]) >= -1e-9;
    const inter = (p, q) => { const a1 = B[1] - A[1], b1 = A[0] - B[0], c1 = a1 * A[0] + b1 * A[1];
      const a2 = q[1] - p[1], b2 = p[0] - q[0], c2 = a2 * p[0] + b2 * p[1]; const det = a1 * b2 - a2 * b1;
      return [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det]; };
    const inp = out; out = [];
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j], Q = inp[(j + 1) % inp.length];
      if (inside(Q)) { if (!inside(P)) out.push(inter(P, Q)); out.push(Q); } else if (inside(P)) out.push(inter(P, Q));
    }
  }
  return out.length < 3 ? 0 : Math.abs(signedArea(out));
}
function pointInPoly(x, y, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function parseDims(label) {
  const m = /(\d+)'\s*-?\s*(\d+)?"?\s*[xX]\s*(\d+)'\s*-?\s*(\d+)?"?/.exec(label || '');
  return m ? [(+m[1]) * 12 + (+(m[2] || 0)), (+m[3]) * 12 + (+(m[4] || 0))] : null;
}

// ---------- load ----------
const floors = {};
for (const F of FLOORS) {
  const f = path.join(DATA, `${F.id}.json`);
  if (!fs.existsSync(f)) { add(F.id, 'file', `${F.id}.json`, 'present', 'missing', null, false, `not found in ${DATA}`); continue; }
  try { floors[F.id] = JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { add(F.id, 'file', `${F.id}.json`, 'valid JSON', 'parse error', null, false, e.message); }
}
const arr = (x) => (Array.isArray(x) ? x : []);

// ---------- 8a. sanity: NaN / non-finite / duplicate ids ----------
function walkNums(o, p, bad) {
  if (typeof o === 'number') { if (!Number.isFinite(o)) bad.push(p); return; }
  if (o === null && /\.(x|y|t|w|d|at|width|sill|head|top|h|z|elevation|height)$|\[\d+\]$/.test(p)) bad.push(p + '=null');
  if (Array.isArray(o)) o.forEach((v, i) => walkNums(v, `${p}[${i}]`, bad));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) walkNums(o[k], `${p}.${k}`, bad);
}
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  const bad = []; walkNums(D, F.id, bad);
  add(F.id, 'sanity', 'numbers finite', '0 bad', `${bad.length} bad`, null, bad.length === 0, bad.slice(0, 6).join(', '));
  for (const coll of ['walls', 'openings', 'rooms', 'columns']) {
    const ids = arr(D[coll]).map((e) => e.id); const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
    if (dup.length) add(F.id, 'sanity', `${coll} unique ids`, 'unique', `dup: ${[...new Set(dup)].join(',')}`, null, false);
  }
  const zero = arr(D.walls).filter((w) => !(len(sub(w.b, w.a)) > 0) || !(w.t > 0));
  if (zero.length) add(F.id, 'sanity', 'walls non-degenerate', 'len>0, t>0', zero.map((w) => w.id).join(','), null, false);
}

// ---------- 3. storey ----------
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  add(F.id, 'storey', 'elevation', ftin(F.elevation), ftin(D.elevation), errPct(F.elevation, D.elevation), D.elevation === F.elevation, 'must be exact');
  add(F.id, 'storey', 'height', ftin(F.height), ftin(D.height), errPct(F.height, D.height), D.height === F.height, 'must be exact');
  const byKind = {};
  for (const w of arr(D.walls)) (byKind[w.kind || '?'] ||= []).push(w);
  for (const [kind, ws] of Object.entries(byKind)) {
    const want = WALL_T[kind];
    if (want) {
      const off = ws.filter((w) => w.t !== want);
      add(F.id, 'wall-thickness', `${kind} walls (${ws.length})`, `${want}"`, off.length ? `${off.length} differ: ${off.slice(0, 8).map((w) => `${w.id}=${w.t}"`).join(' ')}` : `all ${want}"`,
        null, off.length === 0, off.length ? 'flagged: written spec is external 6" / internal 4"' : '', 'warn');
    } else {
      const ts = [...new Set(ws.map((w) => w.t))].sort((a, b) => a - b);
      add(F.id, 'wall-thickness', `${kind} walls (${ws.length})`, 'n/a', `t = ${ts.map((t) => t + '"').join(', ')}`, null, true, 'not in written spec, informational', 'info');
    }
  }
}

// ---------- 1. rooms ----------
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  for (const r of arr(D.rooms)) {
    const nm = `${r.id} ${r.name || ''}`.trim();
    if (!Array.isArray(r.poly) || r.poly.length < 3) { add(F.id, 'room', nm, 'polygon', 'missing', null, false); continue; }
    if (signedArea(r.poly) < 0) add(F.id, 'sanity', `${nm} winding`, 'CCW', 'CW', null, false, 'poly should be counter-clockwise', 'warn');
    const parsed = parseDims(r.label);
    if (parsed && r.labelDims && (parsed[0] !== r.labelDims[0] || parsed[1] !== r.labelDims[1]))
      add(F.id, 'room-label', nm, `${r.label} = [${parsed}]`, `labelDims [${r.labelDims}]`, null, false, 'labelDims disagree with label text');
    if (!r.labelDims) { add(F.id, 'room', nm, 'no label', 'skipped', null, true, 'no written dims', 'info'); continue; }
    const b = bbox(r.poly), [A, B] = r.labelDims;
    const e1 = Math.max(errPct(A, b.w), errPct(B, b.d)), e2 = Math.max(errPct(A, b.d), errPct(B, b.w));
    const swap = e2 < e1, e = Math.min(e1, e2);
    const [ex, ey] = swap ? [B, A] : [A, B];
    const pass = within(ex, b.w) && within(ey, b.d);
    add(F.id, 'room', nm, `${ftin(ex).split(' ')[0]} x ${ftin(ey).split(' ')[0]} (${ex}x${ey}")`, `${ftin(b.w).split(' ')[0]} x ${ftin(b.d).split(' ')[0]} (${r1(b.w)}x${r1(b.d)}")`,
      e, pass, `label ${r.label || A + 'x' + B}; ${swap ? 'label W along y (N-S)' : 'label W along x (E-W)'}; bbox of clear poly`);
  }
  // coverage: every room label on this page exists in data
  const used = new Set();
  const dimsOk = (r, d) => r.labelDims && ((Math.abs(r.labelDims[0] - d[0]) <= 0.5 && Math.abs(r.labelDims[1] - d[1]) <= 0.5) || (Math.abs(r.labelDims[0] - d[1]) <= 0.5 && Math.abs(r.labelDims[1] - d[0]) <= 0.5));
  const key = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');
  const nameOk = (r, n) => { const a = key(r.name), b = key(n); return !!a && !!b && (a.includes(b.slice(0, 4)) || b.includes(a.slice(0, 4))); };
  for (const er of EXP_ROOMS.items.filter((x) => x.page === F.page)) {
    const pool = arr(D.rooms).filter((r) => !used.has(r) && dimsOk(r, er.dims));
    const m = pool.find((r) => nameOk(r, er.name)) || pool[0];
    if (m) used.add(m);
    add(F.id, 'room-coverage', `${er.name} ${er.label}`, 'room in data', m ? `${m.id} ${m.name || ''}` : 'not found', null, !!m,
      m && !nameOk(m, er.name) ? 'dims match but name differs' : 'every room label on the drawing must be modelled (matched by labelDims)');
  }
}

// ---------- 2. openings ----------
const DOOR_TAGS = new Set(['MD', 'RD', 'TD', 'UD']);
const ptToPlan = (reg, pt) => (reg && reg.inPerPt && reg.originPt ? [(pt[0] - reg.originPt[0]) * reg.inPerPt, (reg.originPt[1] - pt[1]) * reg.inPerPt] : null);
const variantKey = (e) => `${e.width}x${e.height}@${e.sill}-${e.head}`;
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  const walls = new Map(arr(D.walls).map((w) => [w.id, w]));
  const perWall = new Map();
  const expHere = EXP_OPEN.items.filter((e) => e.page === F.page);
  for (const o of arr(D.openings)) {
    const nm = `${o.id}${o.tag ? ' ' + o.tag : ''} (${o.type})`;
    const w = walls.get(o.wall);
    if (!w) { add(F.id, 'opening-wall', nm, `wall ${o.wall} exists`, 'missing', null, false); continue; }
    (perWall.get(w.id) || perWall.set(w.id, []).get(w.id)).push(o);
    const L = len(sub(w.b, w.a)), s = o.at - o.width / 2, e = o.at + o.width / 2;
    const inside = s >= -0.5 && e <= L + 0.5;
    if (!inside) add(F.id, 'opening-in-wall', nm, `[0, ${r1(L)}] on ${w.id}`, `[${r1(s)}, ${r1(e)}]`, null, false, 'opening extends beyond wall end');
    if (o.head != null && o.sill != null && o.head <= o.sill) add(F.id, 'opening', nm, 'head > sill', `sill ${o.sill} head ${o.head}`, null, false);
    if (o.head > F.height) add(F.id, 'opening', `${nm} head vs storey`, `<= ${F.height}"`, `${o.head}"`, null, false, 'head above storey height (stair windows: drawing itself does this)', 'warn');
    // position of opening centre in plan
    const u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], pos = [w.a[0] + u[0] * o.at, w.a[1] + u[1] * o.at];
    if (!o.tag) continue;
    let cands = expHere.filter((x) => x.tag === o.tag), exp = null, note = '';
    if (!cands.length) {
      const std = EXP_OPEN.standardDoors[o.tag];
      if (std) { exp = { width: std[0], height: std[1], sill: 0, head: std[1] }; note = `tag not on page ${F.page}; standard ${o.tag} size from SPEC`; }
      else { add(F.id, 'opening-tag', nm, `tag ${o.tag} on page ${F.page}`, 'not on this floor drawing', null, false, `tag exists on pages: ${[...new Set(EXP_OPEN.items.filter((x) => x.tag === o.tag).map((x) => x.page))].join(',') || 'none'}`); continue; }
    } else {
      const variants = [...new Map(cands.map((c) => [variantKey(c), c])).values()];
      if (variants.length === 1) exp = variants[0];
      else {
        const withPos = cands.map((c) => ({ c, p: ptToPlan(D.registration, c.pt) })).filter((x) => x.p);
        const score0 = (c) => Math.abs(c.width - o.width) + Math.abs(c.sill - o.sill) + Math.abs((c.head ?? c.height) - o.head);
        const exact = variants.find((c) => score0(c) < 0.5);
        if (exact) { exp = exact; note = `${variants.length} variants of ${o.tag}; matches one exactly (tag text is offset from windows, so assignment is verified by the coverage check)`; }
        else if (withPos.length) {
          withPos.sort((a, b) => len(sub(a.p, pos)) - len(sub(b.p, pos)));
          exp = withPos[0].c; note = `${variants.length} variants of ${o.tag}; nearest tag text ${r1(len(sub(withPos[0].p, pos)))}" away`;
        } else {
          const score = (c) => Math.abs(c.width - o.width) + Math.abs(c.sill - o.sill) + Math.abs(c.head - o.head);
          exp = [...variants].sort((a, b) => score(a) - score(b))[0]; note = `${variants.length} variants of ${o.tag}, no registration -> best match`;
        }
      }
    }
    const isDoor = DOOR_TAGS.has(o.tag) || o.type === 'door';
    const eS = isDoor && exp.sill == null ? 0 : exp.sill, eH = exp.head ?? exp.height;
    const dims = [['width', exp.width, o.width], ['sill', eS, o.sill], ['head', eH, o.head]];
    const errs = dims.map(([, ex, ac]) => (ex === 0 ? (Math.abs(ac) <= ABS_MIN ? 0 : 100) : errPct(ex, ac)));
    const pass = dims.every(([, ex, ac]) => Number.isFinite(ac) && within(ex, ac));
    add(F.id, 'opening-tag', nm, `W ${ftin(exp.width)} sill ${ftin(eS)} head ${ftin(eH)}`, `W ${ftin(o.width)} sill ${ftin(o.sill)} head ${ftin(o.head)}`,
      Math.max(...errs), pass, [note, exp.text ? `tag "${exp.text}"` : '', ...(exp.notes || [])].filter(Boolean).join('; '));
  }
  // overlaps in the same wall
  for (const [wid, os] of perWall) {
    const s = [...os].sort((a, b) => a.at - b.at);
    for (let i = 1; i < s.length; i++) {
      const gapIn = (s[i].at - s[i].width / 2) - (s[i - 1].at + s[i - 1].width / 2);
      const vOverlap = Math.min(s[i].head, s[i - 1].head) - Math.max(s[i].sill, s[i - 1].sill);
      if (gapIn < -0.5 && vOverlap > 0.5) add(F.id, 'opening-overlap', `${s[i - 1].id} / ${s[i].id} on ${wid}`, 'no overlap', `overlap ${r1(-gapIn)}"`, null, false);
    }
  }
  // coverage: every tag annotation on the drawing has a matching opening
  const groups = new Map();
  for (const e of expHere) { const k = `${e.tag}|${variantKey(e)}`; (groups.get(k) || groups.set(k, []).get(k)).push(e); }
  for (const [k, es] of groups) {
    const e = es[0];
    const n = arr(D.openings).filter((o) => o.tag === e.tag && within(e.width, o.width) && within(e.sill ?? 0, o.sill ?? 0) && within(e.head ?? e.height, o.head ?? NaN)).length;
    add(F.id, 'opening-coverage', `${e.tag} ${e.width}x${e.height} sill ${e.sill}`, `>= ${es.length} opening(s)`, `${n}`, null, n >= es.length, `drawing tag annotations on page ${F.page}`);
  }
  const untagged = arr(D.openings).filter((o) => !o.tag).length;
  if (untagged) add(F.id, 'opening-tag', `${untagged} untagged openings`, 'n/a', 'not checked against tags', null, true, 'width/sill/head unverifiable', 'info');
}

// ---------- 4. outline ----------
function outerExtents(D) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
  for (const w of arr(D.walls).filter((w) => w.kind === 'external')) {
    const d = sub(w.b, w.a); n++;
    if (Math.abs(d[0]) < 1e-6) { x0 = Math.min(x0, w.a[0] - w.t / 2); x1 = Math.max(x1, w.a[0] + w.t / 2); y0 = Math.min(y0, w.a[1], w.b[1]); y1 = Math.max(y1, w.a[1], w.b[1]); }
    else if (Math.abs(d[1]) < 1e-6) { y0 = Math.min(y0, w.a[1] - w.t / 2); y1 = Math.max(y1, w.a[1] + w.t / 2); x0 = Math.min(x0, w.a[0], w.b[0]); x1 = Math.max(x1, w.a[0], w.b[0]); }
    else { const r = wallRect(w, w.t / 2); if (r) { const b = bbox(r); x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); y0 = Math.min(y0, b.y0); y1 = Math.max(y1, b.y1); } }
  }
  return n ? { x0, x1, y0, y1, n } : null;
}
const ext = {};
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  ext[F.id] = outerExtents(D);
  const E = D.slab && Array.isArray(D.slab.poly) && D.slab.poly.length >= 3 ? (() => { const b = bbox(D.slab.poly); return { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, n: 1 }; })() : ext[F.id];
  const sev = F.fullOutline ? 'hard' : 'info';
  if (!E) { add(F.id, 'outline', 'external walls', 'present', 'none', null, !F.fullOutline, '', sev); continue; }
  const note = `floor plate (slab) x ${r1(E.x0)}..${r1(E.x1)}, y ${r1(E.y0)}..${r1(E.y1)}${F.fullOutline ? '' : '; floor may be set back - informational'}`;
  add(F.id, 'outline', 'E-W span (34\'-5")', ftin(OUTLINE.x), ftin(E.x1 - E.x0), errPct(OUTLINE.x, E.x1 - E.x0), within(OUTLINE.x, E.x1 - E.x0), note, sev);
  add(F.id, 'outline', 'N-S span (39\'-7")', ftin(OUTLINE.y), ftin(E.y1 - E.y0), errPct(OUTLINE.y, E.y1 - E.y0), within(OUTLINE.y, E.y1 - E.y0), note, sev);
  if (F.fullOutline) add(F.id, 'outline', 'SW origin at (0,0)', '(0, 0) ±1"', `(${r1(E.x0)}, ${r1(E.y0)})`, null, Math.abs(E.x0) <= 1 && Math.abs(E.y0) <= 1, 'outer SW corner must be the origin');
}

// ---------- 5. areas (informational) ----------
function builtUpArea(D) {
  const ws = arr(D.walls).filter((w) => ENCLOSING.has(w.kind));
  const rooms = arr(D.rooms).filter((r) => Array.isArray(r.poly) && r.poly.length >= 3);
  const pts = [...ws.flatMap((w) => [w.a, w.b]), ...rooms.flatMap((r) => r.poly)];
  if (!pts.length) return null;
  const B = bbox(pts), M = 12, RES = 1;
  const ox = Math.floor(B.x0) - M, oy = Math.floor(B.y0) - M, W = Math.ceil(B.w) + 2 * M, H = Math.ceil(B.d) + 2 * M;
  const grid = new Uint8Array(W * H); // 1 wall, 2 included room, 4 excluded room, 8 outside
  const paint = (poly, bit) => { const b = bbox(poly);
    for (let j = Math.max(0, Math.floor(b.y0 - oy)); j < Math.min(H, Math.ceil(b.y1 - oy)); j++)
      for (let i = Math.max(0, Math.floor(b.x0 - ox)); i < Math.min(W, Math.ceil(b.x1 - ox)); i++)
        if (pointInPoly(ox + i + 0.5, oy + j + 0.5, poly)) grid[j * W + i] |= bit; };
  for (const w of ws) { const r = wallRect(w, w.t / 2); if (r) paint(r, 1); }
  for (const r of rooms) paint(r.poly, NOT_BUILT.has(r.floor) ? 4 : 2);
  const st = [0]; grid[0] |= 8;
  while (st.length) { const k = st.pop(), i = k % W, j = (k / W) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const q = b * W + a; if (grid[q] & 9) continue; grid[q] |= 8; st.push(q); } }
  let n = 0;
  for (let k = 0; k < grid.length; k++) { const g = grid[k]; if (g & 4) continue; if ((g & 1) || (g & 2) || !(g & 8)) n++; }
  return (n * RES * RES) / 144;
}
let winSum = 0, sdSum = 0;
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  const a = builtUpArea(D);
  const slabA = D.slab && Array.isArray(D.slab.poly) ? Math.abs(signedArea(D.slab.poly)) / 144 : null;
  if (a != null) add(F.id, 'area', 'built-up area', sqft(F.builtUp), sqft(a), errPct(F.builtUp, a), within(F.builtUp, a, 0.05),
    `1" raster: external+internal wall footprints (outer faces) + space they enclose + room polys, minus rooms with floor parking/terrace/grass; parapets ignored${slabA != null ? `; slab.poly area ${r1(slabA)} sqft` : ''}. Pass band ±5% (statement rounding/convention unknown)`, 'info');
  for (const o of arr(D.openings)) {
    const ar = (o.width * ((o.head ?? 0) - (o.sill ?? 0))) / 144;
    if (o.type === 'window' || o.type === 'ventilator') winSum += ar; else if (o.type === 'sliding') sdSum += ar;
  }
}
if (Object.keys(floors).length) {
  add('all', 'area', 'window area (windows+ventilators)', sqft(EXP_OPEN.statement.windowAreaSqft), sqft(winSum), errPct(EXP_OPEN.statement.windowAreaSqft, winSum), within(EXP_OPEN.statement.windowAreaSqft, winSum, 0.03),
    `sum width x (head-sill) over all floors; drawing tag table (one opening per tag) sums to ${EXP_OPEN.tableWindowAreaSqft} sqft`, 'info');
  add('all', 'area', 'sliding door area', sqft(EXP_OPEN.statement.slidingDoorSqft), sqft(sdSum), errPct(EXP_OPEN.statement.slidingDoorSqft, sdSum), within(EXP_OPEN.statement.slidingDoorSqft, sdSum), 'type=sliding openings', 'info');
}

// ---------- 6. cross-floor alignment ----------
const withLift = FLOORS.filter((F) => floors[F.id]?.lift?.poly?.length >= 3);
for (const F of withLift) {
  const b = bbox(floors[F.id].lift.poly), e1 = Math.max(errPct(60, b.w), errPct(70, b.d)), e2 = Math.max(errPct(60, b.d), errPct(70, b.w));
  add(F.id, 'lift', 'shaft clear size 5\'0"x5\'10"', '60x70"', `${r1(b.w)}x${r1(b.d)}"`, Math.min(e1, e2), Math.min(e1, e2) <= 1 + 1e-9, 'bbox of lift.poly, either orientation');
}
if (withLift.length > 1) {
  const ref = floors[withLift[0].id].lift.poly;
  for (const F of withLift.slice(1)) {
    const p = floors[F.id].lift.poly;
    const dev = Math.max(...p.map((v) => Math.min(...ref.map((q) => len(sub(v, q))))), ...ref.map((v) => Math.min(...p.map((q) => len(sub(v, q))))));
    add(F.id, 'align', `lift poly vs ${withLift[0].id}`, 'identical ±0.5"', `max vertex dev ${r1(dev)}"`, null, dev <= 0.5 && p.length === ref.length, `${p.length} vs ${ref.length} vertices`);
  }
}
for (const F of FLOORS) if (floors[F.id] && !withLift.includes(F)) add(F.id, 'lift', 'lift.poly', 'present', 'missing', null, false, 'all four drawings show the lift', 'warn');
if (ext.first && ext.second) {
  const A = ext.first, B = ext.second, dev = Math.max(...['x0', 'x1', 'y0', 'y1'].map((k) => Math.abs(A[k] - B[k])));
  add('second', 'align', 'outer faces vs first', 'identical ±0.5"', `max dev ${r1(dev)}"`, null, dev <= 0.5, `info: walls differ on drawing (portico/utility on FF, balconies on SF); FF x ${r1(A.x0)}..${r1(A.x1)} y ${r1(A.y0)}..${r1(A.y1)}; SF x ${r1(B.x0)}..${r1(B.x1)} y ${r1(B.y0)}..${r1(B.y1)}`, 'info');
  const key = (w) => { const d = sub(w.b, w.a); return Math.abs(d[0]) < 1e-6 ? ['v', w.a[0], Math.min(w.a[1], w.b[1]), Math.max(w.a[1], w.b[1])] : Math.abs(d[1]) < 1e-6 ? ['h', w.a[1], Math.min(w.a[0], w.b[0]), Math.max(w.a[0], w.b[0])] : null; };
  const sw = arr(floors.second.walls).filter((w) => w.kind === 'external').map(key).filter(Boolean);
  const un = arr(floors.first.walls).filter((w) => w.kind === 'external').filter((w) => { const k = key(w); return k && !sw.some((s) => s[0] === k[0] && Math.abs(s[1] - k[1]) <= 0.5 && s[2] < k[3] && k[2] < s[3]); });
  add('second', 'align', 'FF external walls with a SF wall on same line', 'all', un.length ? `${un.length} unmatched: ${un.slice(0, 8).map((w) => w.id).join(' ')}` : 'all', null, un.length === 0, 'balconies/set-backs may legitimately differ', 'info');
}
const stairBoxes = FLOORS.filter((F) => arr(floors[F.id]?.stairs).length).map((F) => [F.id, bbox(arr(floors[F.id].stairs).flatMap((s) => arr(s.steps).flatMap((t) => t.poly || [])))]);
for (let i = 1; i < stairBoxes.length; i++) {
  const [a, A] = stairBoxes[i - 1], [b, B] = stairBoxes[i];
  const dev = Math.max(Math.abs(A.x0 - B.x0), Math.abs(A.x1 - B.x1), Math.abs(A.y0 - B.y0), Math.abs(A.y1 - B.y1));
  add(b, 'align', `stair footprint vs ${a}`, 'same ±0.5"', `max dev ${r1(dev)}"`, null, dev <= 0.5, `bbox of treads; ${a} ${r1(A.x0)},${r1(A.y0)}-${r1(A.x1)},${r1(A.y1)}; ${b} ${r1(B.x0)},${r1(B.y0)}-${r1(B.x1)},${r1(B.y1)}`, 'info');
}

// ---------- 7. stairs ----------
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  const stairs = arr(D.stairs);
  if (!stairs.length) { add(F.id, 'stair', 'stairs', 'present', 'none', null, false, 'every drawing shows a stair (UP 1-21)', 'warn'); continue; }
  for (const s of stairs) {
    const tops = arr(s.steps).map((t) => t.top).filter(Number.isFinite).sort((a, b) => a - b);
    if (!tops.length) { add(F.id, 'stair', s.id, 'steps', 'none', null, false); continue; }
    const top = tops[tops.length - 1], n = tops.length;
    // convention A: last tread top = next floor (risers = n); B: last riser lands on the upper slab (risers = n+1)
    const convA = Math.abs(top - F.height) <= 1;
    const r = convA ? F.height / n : F.height / (n + 1);
    const convB = !convA && Math.abs(top + r - F.height) <= 1;
    add(F.id, 'stair', `${s.id} reaches next floor`, ftin(F.height), ftin(convB ? top + r : top), errPct(F.height, convB ? top + r : top), convA || convB,
      convA ? `last tread top ${r1(top)}" = floor-to-floor` : convB ? `last tread ${r1(top)}" + final riser onto upper slab` : `${n} treads, highest top ${r1(top)}"`);
    const diffs = tops.map((t, i) => t - (i ? tops[i - 1] : 0));
    const worst = Math.max(...diffs.map((d) => Math.abs(d - r)));
    add(F.id, 'stair', `${s.id} risers (${convA ? n : n + 1})`, `${r.toFixed(2)}" each, <= 7.5"`, `${r1(Math.min(...diffs))}..${r1(Math.max(...diffs))}"`, (worst / r) * 100,
      worst <= Math.max(r * TOL, 0.1) && r <= 7.5, `riser = storey height / number of risers; worst deviation ${worst.toFixed(2)}"`);
  }
}

// ---------- 8b. rooms vs walls ----------
for (const F of FLOORS) {
  const D = floors[F.id]; if (!D) continue;
  const rects = arr(D.walls).filter((w) => !['low', 'parapet', 'compound'].includes(w.kind)).map((w) => [w, wallRect(w, 0, 1)]).filter(([, r]) => r);
  for (const room of arr(D.rooms)) {
    if (!Array.isArray(room.poly) || room.poly.length < 3) continue;
    const hits = rects.map(([w, r]) => [w.id, clipArea(room.poly, r)]).filter(([, a]) => a > 1);
    add(F.id, 'room-vs-wall', `${room.id} ${room.name || ''}`, 'no wall intrusion > 1"', hits.length ? hits.map(([id, a]) => `${id}:${r1(a)}sq"`).join(' ') : 'clear', null, hits.length === 0,
      'room poly vs wall rect shrunk 1" on every side');
  }
}

// ---------- output ----------
const hard = items.filter((i) => i.severity === 'hard');
const failed = hard.filter((i) => !i.pass);
const warnings = items.filter((i) => i.severity !== 'hard' && !i.pass);
const errs = hard.map((i) => i.errorPct).filter((v) => v != null);
const summary = { total: items.length, passed: items.filter((i) => i.pass).length, failed: failed.length, warnings: warnings.length, maxErrorPct: errs.length ? Math.max(...errs) : 0,
  hardChecks: hard.length, dataDir: path.relative(ROOT, DATA) || '.', floorsLoaded: Object.keys(floors) };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), summary, items }, null, 1));

if (!QUIET) {
  const cols = [['floor', 7], ['kind', 16], ['name', 34], ['expected', 34], ['actual', 34], ['err%', 7], ['', 5]];
  const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n); };
  console.log(cols.map(([h, n]) => cut(h, n)).join(' '));
  console.log(cols.map(([, n]) => '-'.repeat(n)).join(' '));
  for (const i of items) {
    if (ONLY_FAILS && i.pass) continue;
    const st = i.pass ? 'ok' : i.severity === 'hard' ? 'FAIL' : i.severity === 'warn' ? 'WARN' : 'info';
    console.log([cut(i.floor, 7), cut(i.kind, 16), cut(i.name, 34), cut(i.expected, 34), cut(i.actual, 34), cut(i.errorPct == null ? '' : i.errorPct.toFixed(2), 7), st].join(' ') +
      (!i.pass && i.note ? `\n${' '.repeat(8)}↳ ${i.note}` : ''));
  }
  console.log(`\n${summary.passed}/${summary.total} passed · ${summary.failed} hard failures · ${summary.warnings} warnings/info off-target · max hard error ${summary.maxErrorPct.toFixed(2)}% → ${path.relative(process.cwd(), OUT)}`);
}
process.exit(failed.length ? 1 : 0);
