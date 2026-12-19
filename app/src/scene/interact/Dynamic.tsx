// Rendering of the moving parts: door leaves, sliding panels, lift landing doors, shutters, gates and the lift cabin.
// Each part is its own mesh group whose transform is copied from the simulation every frame.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { building, visibleFloorIds } from '../../model';
import { getMat, NO_SHADOW } from '../../materials';
import { useStore } from '../../store';
import { OP_NO_SHADOW } from './materials';
import { smoother, type OpState } from './ops';
import { player, sim } from './sim';

function PartMeshes({ geoms }: { geoms: Record<string, THREE.BufferGeometry> }) {
  return (
    <>
      {Object.entries(geoms).map(([k, g]) => (
        <mesh key={k} geometry={g} material={getMat(k)} castShadow={!NO_SHADOW.has(k) && !OP_NO_SHADOW.has(k)} receiveShadow
          userData={{ kind: 'operable', mat: k }} />
      ))}
    </>
  );
}

function Operable({ op }: { op: OpState }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const last = useRef(-1);
  const sync = () => {
    for (let i = 0; i < op.poses.length; i++) {
      const g = refs.current[i], p = op.poses[i];
      if (!g) continue;
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = p.ry;
      g.visible = p.visible;
    }
  };
  useEffect(() => { sync(); last.current = op.open; });
  useFrame(() => {
    const key = op.open * op.dir + op.dir * 0.001;
    if (key !== last.current) { last.current = key; sync(); }
  });
  // orbit mode: click a door / shutter / gate to operate it
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const st = useStore.getState();
    if (st.mode !== 'orbit' || st.measuring || e.delta > 6) return;
    for (let p: THREE.Object3D | null = e.eventObject; p; p = p.parent) if (!p.visible) return; // hidden storey
    e.stopPropagation();
    sim.use(op, null);
  };
  return (
    <group onClick={onClick}>
      {op.def.parts.map((part, i) => (
        <group key={i} ref={(g) => { refs.current[i] = g; }}>
          <PartMeshes geoms={part.geoms} />
        </group>
      ))}
    </group>
  );
}

/** All operable parts that belong to one storey (rendered inside that storey's group, so floor visibility applies). */
export function FloorOperables({ floorId }: { floorId: string }) {
  const ops = useMemo(() => sim.ops.list.filter((o) => o.def.floorId === floorId), [floorId]);
  return <>{ops.map((o) => <Operable key={o.def.id} op={o} />)}</>;
}

/** The lift cabin (travels between storeys; shown when the storey it is at is shown). */
export function LiftCabin() {
  const lift = sim.lift;
  const floorMode = useStore((s) => s.floorMode);
  const active = useStore((s) => s.activeFloor);
  const vis = useMemo(() => visibleFloorIds(floorMode, active), [floorMode, active]);
  const root = useRef<THREE.Group>(null);
  const dl = useRef<THREE.Group>(null);
  const dr = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!lift || !root.current) return;
    const d = lift.def;
    root.current.position.set(d.x, lift.y, d.z);
    let fid = building.floors[0]?.id ?? '';
    for (const f of building.floors) if (lift.y >= f.elevation - 0.6) fid = f.id;
    root.current.visible = vis.has(fid);
    const o = smoother(lift.doorOpen) * d.doorTravel;
    if (dl.current) dl.current.position.set(-d.doorX - o, 0, d.doorZ);
    if (dr.current) dr.current.position.set(d.doorX + o, 0, d.doorZ);
  });
  if (!lift) return null;
  const d = lift.def;
  return (
    <group ref={root} position={[d.x, lift.y, d.z]} rotation-y={d.ry}>
      <PartMeshes geoms={d.cabin} />
      <group ref={dl} position={[-d.doorX, 0, d.doorZ]}><PartMeshes geoms={d.door} /></group>
      <group ref={dr} position={[d.doorX, 0, d.doorZ]}><PartMeshes geoms={d.door} /></group>
      <pointLight position={d.light} intensity={2.2} distance={3.2} decay={2} color="#fff1dc" />
    </group>
  );
}

/** Advances doors / shutters / gates / lift every frame (in orbit mode too) and keeps the collision layers in sync. */
export function SimDriver() {
  const showFurniture = useStore((s) => s.showFurniture);
  const showContext = useStore((s) => s.showContext);
  useEffect(() => { sim.setFurniture(showFurniture); }, [showFurniture]);
  useEffect(() => { sim.setContext(showContext); }, [showContext]);
  const acc = useRef(0);
  useFrame((_, dt) => {
    sim.update(Math.min(dt, 0.05), player.body);
    acc.current += dt;
    if (acc.current > 1) { acc.current = 0; sim.refresh(); }
  }, -1);
  return null;
}
