import { useEffect, useRef, useState } from 'react';
import { building, checks, lint, source } from '../model';
import { setXray } from '../materials';
import { orbitApi } from '../scene/Scene';
import { isTouch, walkApi } from '../scene/WalkControls';
import { compassRef, touchInput, useStore, type FloorMode } from '../store';
import { ftIn, K, metres } from '../units';
import { parseDims } from '../validate';
import { GraphicsPanel } from './GraphicsPanel';
import { WalkHud } from './WalkHud';

const TITLE = 'Proposed Residence — Mr. Shyam, Bengaluru · Interactive 3D';

function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="toggle" title={hint}>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Panel() {
  const s = useStore();
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth > 700);
  const pts = s.measurePts;
  const d = pts.length === 2 ? pts[0].distanceTo(pts[1]) : null;
  const dh = pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].z - pts[1].z) : null;
  const dv = pts.length === 2 ? Math.abs(pts[0].y - pts[1].y) : null;

  const enterWalk = () => {
    s.set({ mode: 'walk', floorMode: 'all', measuring: false, measurePts: [], selected: null });
  };

  return (
    <div className={`panel ${open ? '' : 'collapsed'}`}>
      <button className="panel-toggle" onClick={() => setOpen(!open)} aria-label="toggle panel">{open ? '⟨' : '☰'}</button>
      {open && (
        <div className="panel-body">
          <section>
            <h4>Navigate</h4>
            <div className="seg">
              <button className={s.mode === 'orbit' ? 'on' : ''} onClick={() => s.set({ mode: 'orbit' })}>Orbit</button>
              <button className={s.mode === 'walk' ? 'on' : ''} onClick={enterWalk}>Walk</button>
            </div>
            {s.mode === 'orbit' ? (
              <div className="row">
                <button onClick={() => orbitApi.home()}>Home view</button>
                <button onClick={() => orbitApi.top()}>Top view</button>
              </div>
            ) : (
              <div className="row">
                <button onClick={() => walkApi.respawn()}>Back to entrance</button>
              </div>
            )}
          </section>

          <section>
            <h4>Floors</h4>
            <div className="seg small">
              {(['all', 'isolate', 'cutaway'] as FloorMode[]).map((m) => (
                <button key={m} className={s.floorMode === m ? 'on' : ''} onClick={() => s.set({ floorMode: m })}
                  title={m === 'cutaway' ? 'Hide floors above the selected one' : m === 'isolate' ? 'Show only the selected floor' : 'Show every floor'}>
                  {m === 'all' ? 'All' : m === 'isolate' ? 'Isolate' : 'Cut-away'}
                </button>
              ))}
            </div>
            <div className="floor-list">
              {[...building.floors].reverse().map((f) => (
                <button key={f.id}
                  className={s.activeFloor === f.id && s.floorMode !== 'all' ? 'on' : ''}
                  onClick={() => s.set({ activeFloor: f.id, floorMode: s.floorMode === 'all' ? 'cutaway' : s.floorMode })}>
                  <span>{f.name}</span>
                  <small>FFL +{ftIn(f.elevation / K)}</small>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h4>Display</h4>
            <Toggle label="Room labels" value={s.showLabels} onChange={(v) => s.set({ showLabels: v })}
              hint="Labels show for the selected floor (Isolate / Cut-away) or the floor you are walking on" />
            {s.showLabels && s.floorMode === 'all' && s.mode === 'orbit' && <div className="note">Pick a floor above to see its room labels.</div>}
            <Toggle label="Furniture" value={s.showFurniture} onChange={(v) => s.set({ showFurniture: v })} />
            <Toggle label="Roof / headroom slabs" value={s.showRoof} onChange={(v) => s.set({ showRoof: v })} />
            <Toggle label="Surroundings" value={s.showContext} onChange={(v) => s.set({ showContext: v })} hint="Neighbouring buildings, roads and trees" />
            <Toggle label="X-ray walls" value={s.xray} onChange={(v) => { setXray(v); s.set({ xray: v }); }} />
          </section>

          <GraphicsPanel />

          <section>
            <h4>Tools</h4>
            <div className="row">
              <button className={s.measuring ? 'on' : ''} onClick={() => s.set({ measuring: !s.measuring, measurePts: [], selected: null })}>
                {s.measuring ? 'Measuring… (click 2 points)' : 'Measure'}
              </button>
              {pts.length > 0 && <button onClick={() => s.set({ measurePts: [] })}>Clear</button>}
            </div>
            {d !== null && (
              <div className="measure-out">
                <div className="big">{ftIn(d / K)} <small>{d.toFixed(3)} m</small></div>
                <div>horizontal {ftIn(dh! / K)} · vertical {ftIn(dv! / K)}</div>
              </div>
            )}
            <div className="row">
              <button onClick={() => s.set({ checksOpen: true })}>Assumptions &amp; checks</button>
              <button onClick={() => s.set({ helpOpen: true })}>Help</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function RoomCard() {
  const r = useStore((s) => s.selected);
  const set = useStore((s) => s.set);
  if (!r) return null;
  const floor = building.floors.find((f) => f.id === r.floorId);
  const written = r.room.labelDims ?? parseDims(r.room.label);
  let err: number | null = null;
  if (written) {
    const e1 = Math.max(Math.abs(r.dims.w - written[0]) / written[0], Math.abs(r.dims.d - written[1]) / written[1]);
    const e2 = Math.max(Math.abs(r.dims.w - written[1]) / written[1], Math.abs(r.dims.d - written[0]) / written[0]);
    err = Math.min(e1, e2) * 100;
  }
  return (
    <div className="card room-card">
      <button className="close" onClick={() => set({ selected: null })}>×</button>
      <div className="eyebrow">{floor?.name}</div>
      <h3>{r.room.name}</h3>
      <table>
        <tbody>
          <tr><th>Written on drawing</th><td>{r.room.label || '—'}</td></tr>
          <tr><th>Modelled clear (E–W × N–S)</th><td>{ftIn(r.dims.w)} × {ftIn(r.dims.d)}<br /><small>{metres(r.dims.w)} × {metres(r.dims.d)}</small></td></tr>
          <tr><th>Floor area (clear)</th><td>{r.areaSqft.toFixed(1)} sq ft <small>({(r.areaSqft * 0.092903).toFixed(2)} m²)</small></td></tr>
          {err !== null && <tr><th>Deviation from written</th><td className={err <= 1 ? 'pass' : 'fail'}>{err.toFixed(2)} %</td></tr>}
          <tr><th>Finish</th><td>{r.finish}</td></tr>
          <tr><th>Floor level</th><td>FFL +{ftIn((floor?.elevation ?? 0) / K)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

function Compass() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { compassRef.el = ref.current; return () => { compassRef.el = null; }; }, []);
  return (
    <div className="compass" title="North">
      <div ref={ref} className="compass-rose">
        <svg viewBox="-50 -50 100 100" width="76" height="76">
          <circle r="46" fill="rgba(255,255,255,0.85)" stroke="#334" strokeWidth="1.5" />
          <path d="M0,-30 L8,0 L0,-5 L-8,0 Z" fill="#d23a3a" />
          <path d="M0,30 L8,0 L0,5 L-8,0 Z" fill="#8a8f99" />
          <text y="-33" textAnchor="middle" fontSize="13" fontWeight="700" fill="#d23a3a">N</text>
          <text x="38" y="4" textAnchor="middle" fontSize="10" fill="#334">E</text>
          <text x="-38" y="4" textAnchor="middle" fontSize="10" fill="#334">W</text>
          <text y="42" textAnchor="middle" fontSize="10" fill="#334">S</text>
        </svg>
      </div>
    </div>
  );
}

function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<[number, number]>([0, 0]);
  const id = useRef<number | null>(null);
  const handle = (t: { clientX: number; clientY: number }) => {
    const r = base.current!.getBoundingClientRect();
    let x = t.clientX - (r.left + r.width / 2), y = t.clientY - (r.top + r.height / 2);
    const m = r.width / 2;
    const l = Math.hypot(x, y);
    if (l > m) { x = (x / l) * m; y = (y / l) * m; }
    setKnob([x, y]);
    touchInput.x = x / m; touchInput.y = y / m;
  };
  const end = () => { id.current = null; setKnob([0, 0]); touchInput.x = 0; touchInput.y = 0; };
  return (
    <div ref={base} className="joystick"
      onPointerDown={(e) => { id.current = e.pointerId; (e.target as HTMLElement).setPointerCapture(e.pointerId); handle(e); }}
      onPointerMove={(e) => { if (id.current === e.pointerId) handle(e); }}
      onPointerUp={end} onPointerCancel={end}>
      <div className="knob" style={{ transform: `translate(${knob[0]}px, ${knob[1]}px)` }} />
    </div>
  );
}

function LookPad({ full = false }: { full?: boolean }) {
  const last = useRef<[number, number] | null>(null);
  return (
    <div className={`lookpad ${full ? 'full' : ''}`}
      onPointerDown={(e) => { last.current = [e.clientX, e.clientY]; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!last.current) return;
        touchInput.lookDX += e.clientX - last.current[0];
        touchInput.lookDY += e.clientY - last.current[1];
        last.current = [e.clientX, e.clientY];
      }}
      onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }} />
  );
}

function WalkOverlay() {
  const mode = useStore((s) => s.mode);
  const locked = useStore((s) => s.locked);
  const dragLook = useStore((s) => s.dragLook);
  const set = useStore((s) => s.set);
  if (mode !== 'walk') return null;
  // crosshair, prompts, minimap and key legend come from <WalkHud/>
  if (locked && dragLook) return <LookPad full />;
  if (isTouch()) {
    return (
      <>
        <LookPad />
        <Joystick />
        <button className="exit-walk" onClick={() => set({ mode: 'orbit' })}>Exit walk</button>
      </>
    );
  }
  if (locked) return null;
  return (
    <div className="walk-start">
      <div className="card">
        <h3>Walk-through</h3>
        <p>You start on the road in front of the house. Open the gate, walk in, and take the stairs or the lift between floors. Walls, glass, railings and furniture are solid.</p>
        <ul>
          <li><b>W A S D</b> / arrows — move, <b>Shift</b> — run</li>
          <li><b>Mouse</b> — look around</li>
          <li><b>E</b> (or click) — open / close the door, gate or shutter you are looking at; call the lift</li>
          <li>In the lift: <b>E</b>, then <b>G · 1 · 2 · T</b> to choose a floor</li>
          <li><b>M</b> — floor map, <b>H</b> — hide the key legend</li>
          <li><b>Esc</b> — release the mouse to use the panel</li>
        </ul>
        <div className="row">
          <button className="primary" onClick={() => walkApi.lock()}>Click to start walking</button>
          <button onClick={() => walkApi.respawn()}>Back to the road</button>
          <button onClick={() => set({ mode: 'orbit' })}>Back to orbit</button>
        </div>
      </div>
    </div>
  );
}

function fmtVal(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return Number.isInteger(v) ? `${v}" (${ftIn(v)})` : v.toFixed(2);
  if (Array.isArray(v)) return v.map(fmtVal).join(' × ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function ChecksModal() {
  const open = useStore((s) => s.checksOpen);
  const set = useStore((s) => s.set);
  if (!open) return null;
  const items = checks?.items ?? [];
  const passN = items.filter((i) => i.pass).length;
  const hard = items.filter((i) => (i.severity ?? 'hard') === 'hard');
  const hardPass = hard.filter((i) => i.pass).length;
  const rowClass = (i: (typeof items)[number]) => (i.pass ? 'pass' : i.severity === 'warn' ? 'warn' : i.severity === 'info' ? 'info' : 'fail');
  const warnings = building.floors.flatMap((f) => f.warnings);
  return (
    <div className="modal" onClick={() => set({ checksOpen: false })}>
      <div className="card modal-card" onClick={(e) => e.stopPropagation()}>
        <button className="close" onClick={() => set({ checksOpen: false })}>×</button>
        <h3>Assumptions &amp; checks</h3>
        <p className="muted">Data source: <b>{source === 'real' ? 'drawing-derived JSON (data/*.json)' : 'built-in FIXTURE (placeholder)'}</b>. All model values are derived from the written dimensions on the AutoCAD drawing; anything not written is listed below as an assumption.</p>

        {building.floors.map((f) => (
          <div key={f.id} className="floor-notes">
            <h4>{f.name} <small>FFL +{ftIn(f.elevation / K)} · storey {ftIn(f.data.height)}</small></h4>
            {(f.data.assumptions?.length ?? 0) > 0 && (<><h5>Assumptions</h5><ul>{f.data.assumptions!.map((a, i) => <li key={i}>{a}</li>)}</ul></>)}
            {(f.data.discrepancies?.length ?? 0) > 0 && (<><h5>Discrepancies in the drawing</h5><ul className="disc">{f.data.discrepancies!.map((a, i) => <li key={i}>{a}</li>)}</ul></>)}
          </div>
        ))}

        <h4>Dimension checks {checks?.generated && <small>generated {new Date(checks.generated).toLocaleString()}</small>}</h4>
        {!checks ? <p className="muted">No <code>data/checks.json</code> found.</p> : (
          <>
            {checks.summary && <p className="muted">{Object.entries(checks.summary).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')}</p>}
            <p><b>{hardPass} / {hard.length}</b> hard dimension checks pass (±1%) · {passN} / {items.length} checks overall (warnings / info items are flagged, not failures).</p>
            <div className="table-wrap">
              <table className="checks">
                <thead><tr><th>Floor</th><th>Kind</th><th>Item</th><th>Expected</th><th>Modelled</th><th>Error</th><th></th></tr></thead>
                <tbody>
                  {items.map((it, i) => (
                    <tr key={i} className={rowClass(it)} title={it.note}>
                      <td>{it.floor}</td><td>{it.kind}</td><td>{it.name}{it.note && <span className="muted"> ⓘ</span>}</td>
                      <td>{fmtVal(it.expected)}</td><td>{fmtVal(it.actual)}</td>
                      <td>{typeof it.errorPct === 'number' ? `${it.errorPct.toFixed(2)}%` : '—'}</td>
                      <td>{it.pass ? '✓' : it.severity === 'warn' ? '!' : it.severity === 'info' ? 'i' : '✗'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <h4>Viewer self-check</h4>
        <ul className="lint">
          {lint.map((l, i) => <li key={i} className={l.level}>[{l.floor}] {l.msg}</li>)}
          {warnings.map((w, i) => <li key={'w' + i} className="warn">{w}</li>)}
        </ul>
      </div>
    </div>
  );
}

function Help() {
  const open = useStore((s) => s.helpOpen);
  const set = useStore((s) => s.set);
  if (!open) return null;
  return (
    <div className="modal" onClick={() => set({ helpOpen: false })}>
      <div className="card modal-card" onClick={(e) => e.stopPropagation()}>
        <button className="close" onClick={() => set({ helpOpen: false })}>×</button>
        <h3>How to use</h3>
        <ul>
          <li><b>Orbit</b>: left-drag rotate · right-drag / two-finger pan · wheel / pinch zoom.</li>
          <li><b>Click a room</b> to see its written size, modelled clear size and area.</li>
          <li><b>Floors → Cut-away</b> hides every floor above the one you pick so you can look into it from above. <b>Isolate</b> shows one floor only.</li>
          <li><b>Measure</b>: click two points on any surface. Distances in feet-inches and metres.</li>
          <li><b>Walk</b>: first-person from the road in front of the house. <b>W A S D</b> move, <b>Shift</b> run, mouse look. Everything is solid — use the doors: look at a door, gate, shutter or the lift button and press <b>E</b> (or click / tap the button) to open or close it.</li>
          <li><b>Stairs &amp; lift</b>: walk up and down the stairs, or call the lift with <b>E</b>, step in, press <b>E</b> again and choose <b>G · 1 · 2 · T</b>.</li>
          <li><b>M</b> toggles the floor map, <b>H</b> the key legend, <b>B</b> a subtle head-bob (off by default). In orbit mode, clicking a door, gate or shutter opens / closes it too.</li>
        </ul>
        <p className="muted">Coordinates: origin at the south-west outer corner of the building; North is up on the drawing. Dimensions follow the written dimensions of the drawing.</p>
      </div>
    </div>
  );
}

export function UI() {
  const measuring = useStore((s) => s.measuring);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.code === 'Escape') useStore.getState().set({ checksOpen: false, helpOpen: false }); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <>
      <header className="topbar">
        <h1>{TITLE}</h1>
        {source !== 'real' && <span className="badge warn">FIXTURE DATA — placeholder geometry</span>}
      </header>
      <Panel />
      <RoomCard />
      <Compass />
      <WalkOverlay />
      <WalkHud />
      <ChecksModal />
      <Help />
      {measuring && <div className="tool-hint">Measure: click two points on any surface</div>}
    </>
  );
}
