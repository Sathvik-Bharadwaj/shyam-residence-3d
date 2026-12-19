// Schema / accuracy lint run by the app (shown in the Assumptions & checks panel) and by `npm run check`.
import type { FloorData } from './types';
import { polyBBox } from './units';

export interface LintItem { level: 'error' | 'warn' | 'ok'; floor: string; msg: string }

const TAG_RE = /(\d+)'\s*-?\s*(\d+(?:\.\d+)?)?"?\s*[xX×]\s*(\d+)'\s*-?\s*(\d+(?:\.\d+)?)?"?/;

/** Parse a written size like 18'11"X11'5" → [227, 137] inches. */
export function parseDims(s?: string): [number, number] | null {
  if (!s) return null;
  const m = s.replace(/[’′]/g, "'").replace(/[”″]/g, '"').match(TAG_RE);
  if (!m) return null;
  return [Number(m[1]) * 12 + Number(m[2] ?? 0), Number(m[3]) * 12 + Number(m[4] ?? 0)];
}

const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

export function lintFloors(floors: FloorData[]): LintItem[] {
  const out: LintItem[] = [];
  const add = (level: LintItem['level'], floor: string, msg: string) => out.push({ level, floor, msg });

  for (const f of floors) {
    const F = f.id ?? '?';
    if (!isNum(f.elevation) || !isNum(f.height)) add('error', F, 'elevation/height missing');
    const walls = new Map((f.walls ?? []).map((w) => [w.id, w]));
    if ((f.walls ?? []).length !== walls.size) add('error', F, 'duplicate wall ids');
    for (const w of f.walls ?? []) {
      if (!Array.isArray(w.a) || !Array.isArray(w.b) || !isNum(w.t)) add('error', F, `wall ${w.id}: bad a/b/t`);
      else if (Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) < 0.5) add('warn', F, `wall ${w.id}: zero length`);
    }
    let openOk = 0;
    for (const o of f.openings ?? []) {
      const w = walls.get(o.wall);
      if (!w) { add('error', F, `opening ${o.id}: wall "${o.wall}" not found`); continue; }
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      if (!isNum(o.at) || !isNum(o.width) || !isNum(o.head)) { add('error', F, `opening ${o.id}: at/width/head must be numbers`); continue; }
      if (o.at - o.width / 2 < -0.5 || o.at + o.width / 2 > L + 0.5)
        add('error', F, `opening ${o.id} (${o.tag ?? o.type}) [${(o.at - o.width / 2).toFixed(1)}..${(o.at + o.width / 2).toFixed(1)}] outside wall ${w.id} length ${L.toFixed(1)}`);
      else openOk++;
      if ((o.sill ?? 0) >= o.head) add('error', F, `opening ${o.id}: sill ≥ head`);
      const tagDims = parseDims(o.tag);
      if (tagDims && Math.abs(tagDims[0] - o.width) > 0.5)
        add('warn', F, `opening ${o.id} tag ${o.tag} width ${tagDims[0]}" ≠ modelled ${o.width}"`);
    }
    if (openOk) add('ok', F, `${openOk} openings lie within their walls`);

    let roomOk = 0;
    for (const r of f.rooms ?? []) {
      if (!r.poly || r.poly.length < 3) { add('error', F, `room ${r.id} (${r.name}): no polygon`); continue; }
      const dims = r.labelDims ?? parseDims(r.label);
      if (!dims) continue;
      const bb = polyBBox(r.poly);
      // labelDims order is not fixed by the spec — compare in the orientation that fits best
      const e1 = Math.max(Math.abs(bb.w - dims[0]) / dims[0], Math.abs(bb.d - dims[1]) / dims[1]);
      const e2 = Math.max(Math.abs(bb.w - dims[1]) / dims[1], Math.abs(bb.d - dims[0]) / dims[0]);
      const e = Math.min(e1, e2) * 100;
      if (e > 1) add('error', F, `room ${r.name}: bbox ${bb.w.toFixed(1)}×${bb.d.toFixed(1)} vs label ${dims[0]}×${dims[1]} (${e.toFixed(2)}% > 1%)`);
      else roomOk++;
    }
    if (roomOk) add('ok', F, `${roomOk} rooms within ±1% of their written size`);
    if (!f.slab?.poly?.length) add('warn', F, 'no slab polygon');
    for (const s of f.stairs ?? [])
      for (const st of s.steps) if (!isNum(st.top) || st.poly.length < 3) add('error', F, `stair ${s.id}: bad step`);
  }

  // stacking: next floor elevation = elevation + height
  const sorted = [...floors].sort((a, b) => a.elevation - b.elevation);
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (Math.abs(a.elevation + a.height - b.elevation) > 0.5)
      add('warn', a.id, `elevation ${a.elevation} + height ${a.height} ≠ ${b.id} elevation ${b.elevation}`);
  }
  return out;
}
