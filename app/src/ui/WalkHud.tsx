// Walk-mode heads-up display: where you are, what you can use, a small plan of the current floor, key legend,
// and the lift's floor panel. Rendered at the top level of the UI; deliberately quiet.
import { useEffect, useMemo, useRef } from 'react';
import { building } from '../model';
import { isTouch } from '../scene/WalkControls';
import { player, sim, useHud, walkActions } from '../scene/interact/sim';
import { useStore } from '../store';
import { K, polyBBox } from '../units';
import type { FloorData, Opening, Wall } from '../types';

const PAD = 34; // inches of margin around the plan

function wallPoint(w: Wall, u: number): [number, number] {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
  return [w.a[0] + ((w.b[0] - w.a[0]) / L) * u, w.a[1] + ((w.b[1] - w.a[1]) / L) * u];
}
const pts = (p: number[][]) => p.map(([x, y]) => `${x},${y}`).join(' ');

/** Static plan of one storey (plan inches, y up — the parent flips it). */
function Plan({ f }: { f: FloorData }) {
  const walls = new Map((f.walls ?? []).map((w) => [w.id, w]));
  const slab = f.slab as { poly?: number[][]; plate?: number[][] } | undefined;
  const plate = slab?.plate?.length ? slab.plate : slab?.poly;
  const gap = (o: Opening) => {
    const w = walls.get(o.wall);
    if (!w) return null;
    const a = wallPoint(w, o.at - o.width / 2), b = wallPoint(w, o.at + o.width / 2);
    const isWin = o.type === 'window' || o.type === 'ventilator';
    return (
      <g key={o.id}>
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="mm-gap" strokeWidth={w.t + 1.5} />
        {isWin && <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="mm-win" />}
      </g>
    );
  };
  return (
    <>
      {plate && <polygon points={pts(plate)} className="mm-slab" />}
      {(f.stairs ?? []).flatMap((s) => (s.steps ?? []).map((st, i) => (
        <polygon key={s.id + i} points={pts(st.poly)} className="mm-step" />
      )))}
      {f.lift?.poly && <polygon points={pts(f.lift.poly)} className="mm-lift" />}
      {(f.columns ?? []).map((c) => (
        <rect key={c.id} x={c.x - c.w / 2} y={c.y - c.d / 2} width={c.w} height={c.d} className="mm-col" />
      ))}
      {(f.walls ?? []).map((w) => {
        const low = w.kind === 'parapet' || w.kind === 'low' || (w.h !== undefined && w.h < 60);
        return <line key={w.id} x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} className={low ? 'mm-low' : 'mm-wall'} strokeWidth={low ? Math.min(w.t, 4) : w.t} />;
      })}
      {(f.openings ?? []).map(gap)}
      {(f.railings ?? []).map((r, i) => (
        <line key={'r' + i} x1={r.a[0]} y1={r.a[1]} x2={r.b[0]} y2={r.b[1]} className="mm-low" strokeWidth={2} />
      ))}
    </>
  );
}

function Minimap() {
  const floorId = useStore((s) => s.currentWalkFloor) ?? building.floors[0]?.id;
  const fb = building.floors.find((f) => f.id === floorId) ?? building.floors[0];
  const arrow = useRef<SVGGElement>(null);
  const box = useMemo(() => {
    const g = building.floors[0]?.data;
    const outline = g?.site?.plot?.length ? g.site.plot : (g?.slab?.poly ?? [[0, 0], [400, 0], [400, 460], [0, 460]]);
    const bb = polyBBox(outline);
    return { x0: bb.minX - PAD, y0: bb.minY - PAD, w: bb.w + 2 * PAD, h: bb.d + 2 * PAD };
  }, []);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const b = player.body, a = arrow.current;
      if (!b || !a) return;
      const x = Math.min(box.x0 + box.w - 8, Math.max(box.x0 + 8, b.x / K));
      const y = Math.min(box.y0 + box.h - 8, Math.max(box.y0 + 8, -b.z / K));
      a.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((player.yaw * 180) / Math.PI).toFixed(1)})`);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [box]);
  if (!fb) return null;
  const W = 156, H = Math.round((W * box.h) / box.w);
  const plot = building.floors[0]?.data.site?.plot;
  return (
    <div className={`minimap ${isTouch() ? 'touch' : ''}`} aria-hidden>
      <svg width={W} height={H} viewBox={`${box.x0} ${-(box.y0 + box.h)} ${box.w} ${box.h}`}>
        <g transform="scale(1,-1)">
          {plot && <polygon points={pts(plot)} className="mm-plot" />}
          <Plan f={fb.data} />
          <g ref={arrow}>
            <circle r={15} className="mm-me-halo" />
            <polygon points="0,17 -10,-11 0,-5 10,-11" className="mm-me" />
          </g>
        </g>
      </svg>
      <div className="mm-cap"><span>{fb.name}</span><span className="mm-n">N ↑</span></div>
    </div>
  );
}

function LiftPanel() {
  const lift = sim.lift;
  if (!lift) return null;
  return (
    <div className="lift-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="lp-title">Lift</div>
      <div className="lp-row">
        {lift.def.floors.slice().reverse().map((f) => {
          const k = lift.def.floors.indexOf(f);
          return (
            <button key={f.id} className={k === lift.at ? 'here' : ''} onClick={() => walkActions.liftGo(k)} title={f.name}>
              <b>{f.short}</b><span>{f.name}</span>
            </button>
          );
        })}
      </div>
      <div className="lp-foot">{isTouch() ? 'Tap a floor' : <>Press <kbd>G</kbd> <kbd>1</kbd> <kbd>2</kbd> <kbd>T</kbd> · <kbd>Esc</kbd> cancel</>}</div>
    </div>
  );
}

export function WalkHud() {
  const mode = useStore((s) => s.mode);
  const locked = useStore((s) => s.locked);
  const dragLook = useStore((s) => s.dragLook);
  const hud = useHud();
  if (mode !== 'walk') return null;
  const touch = isTouch();
  if (!locked && !touch) return null;
  const where = [hud.floorName, hud.roomName].filter(Boolean).join(' · ');
  return (
    <>
      <div className={`crosshair ${hud.prompt ? 'active' : ''}`} />
      {where && <div className="hud-where">{where}{hud.liftStatus && <em>{hud.liftStatus}</em>}</div>}
      {hud.prompt && !hud.liftPanel && (touch
        ? <button className="hud-use" onClick={() => walkActions.interact()}>{hud.prompt}</button>
        : (
          <div className="hud-prompt">
            <kbd>E</kbd><span>{hud.prompt}</span>
            {hud.hint && <small>{hud.hint}</small>}
          </div>
        ))}
      {hud.liftPanel && <LiftPanel />}
      {hud.minimap && <Minimap />}
      {touch && <button className="hud-map-btn" onClick={() => hud.set({ minimap: !hud.minimap })}>Map</button>}
      {hud.legend && !touch && (
        <div className="walk-hint legend">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span>
          <span><kbd>Shift</kbd> run</span>
          <span>{dragLook ? 'drag' : 'mouse'} look</span>
          <span><kbd>E</kbd> use doors &amp; lift</span>
          <span><kbd>M</kbd> map</span>
          <span><kbd>H</kbd> hide keys</span>
          <span><kbd>Esc</kbd> {dragLook ? 'stop' : 'release'}</span>
        </div>
      )}
    </>
  );
}
