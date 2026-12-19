import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { building, visibleFloorIds } from '../model';
import { getMat, highlightMat, NO_SHADOW } from '../materials';
import { useStore } from '../store';
import type { FloorBuild } from '../geometry/build';
import { K, pointInPoly } from '../units';

function Merged({ geoms, cast = true }: { geoms: Record<string, THREE.BufferGeometry>; cast?: boolean }) {
  return (
    <>
      {Object.entries(geoms).map(([k, g]) => (
        <mesh key={k} geometry={g} material={getMat(k)} castShadow={cast && !NO_SHADOW.has(k)} receiveShadow userData={{ kind: 'merged', mat: k }} />
      ))}
    </>
  );
}

function Floor({ fb, visible }: { fb: FloorBuild; visible: boolean }) {
  const showFurniture = useStore((s) => s.showFurniture);
  const showRoof = useStore((s) => s.showRoof);
  const showLabels = useStore((s) => s.showLabels);
  const selected = useStore((s) => s.selected);
  const mode = useStore((s) => s.mode);
  const walkFloor = useStore((s) => s.currentWalkFloor);
  const floorMode = useStore((s) => s.floorMode);
  const activeFloor = useStore((s) => s.activeFloor);
  // labels only for one storey at a time, otherwise they pile up through the floors
  const labelsOn = showLabels && visible &&
    (mode === 'walk' ? walkFloor === fb.id : floorMode !== 'all' && activeFloor === fb.id);

  return (
    <group visible={visible} userData={{ floorId: fb.id }}>
      <Merged geoms={fb.groups.structure} />
      <Merged geoms={fb.groups.railing} />
      <Merged geoms={fb.groups.glass} cast={false} />
      <group visible={showFurniture}>
        <Merged geoms={fb.groups.furniture} />
      </group>
      <group visible={showRoof}>
        <Merged geoms={fb.groups.roof} />
      </group>
      {fb.rooms.map((r) => r.geometry && (
        <mesh
          key={r.room.id}
          geometry={r.geometry}
          material={selected === r ? highlightMat : getMat(`floor:${r.finish}`)}
          receiveShadow
          userData={{ kind: 'room', room: r }}
        />
      ))}
      {labelsOn &&
        fb.rooms.map((r) => (
          <Html key={r.room.id} position={r.labelPos} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className="room-label">
              <b>{r.room.name}</b>
              {r.room.label && <span>{r.room.label}</span>}
            </div>
          </Html>
        ))}
      {labelsOn &&
        fb.labels.map((l, i) => (
          <Html key={'l' + i} position={l.pos} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className="plan-label">{l.text}</div>
          </Html>
        ))}
    </group>
  );
}

function Site() {
  const showLabels = useStore((s) => s.showLabels);
  const mode = useStore((s) => s.mode);
  return (
    <group>
      <Merged geoms={building.site} cast={false} />
      <mesh rotation-x={-Math.PI / 2} position={[building.bounds.center.x, -0.06, building.bounds.center.z]} receiveShadow>
        <circleGeometry args={[400, 48]} />
        <meshStandardMaterial color="#b9c4a2" roughness={1} />
      </mesh>
      {showLabels && mode === 'orbit' &&
        building.roadLabels.map((l, i) => (
          <Html key={i} position={l.pos} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className="road-label">{l.text}</div>
          </Html>
        ))}
    </group>
  );
}

function isShown(o: THREE.Object3D | null): boolean {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** Find the room containing a world point on a given floor (by plan polygon). */
function roomAt(point: THREE.Vector3, floorId: string) {
  const fb = building.floors.find((f) => f.id === floorId);
  if (!fb) return null;
  const x = point.x / K, y = -point.z / K;
  return fb.rooms.find((r) => pointInPoly(x, y, r.room.poly)) ?? null;
}

function floorOf(o: THREE.Object3D): string | null {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData?.floorId) return p.userData.floorId;
  return null;
}

export function Building() {
  const floorMode = useStore((s) => s.floorMode);
  const active = useStore((s) => s.activeFloor);
  const vis = useMemo(() => visibleFloorIds(floorMode, active), [floorMode, active]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    const st = useStore.getState();
    if (st.mode === 'walk' && st.locked) return;
    if (e.delta > 6) return; // was a drag
    const hit = e.intersections.find((i) => isShown(i.object) && !((i.object as THREE.Mesh).material as THREE.Material)?.transparent);
    if (!hit) return;
    e.stopPropagation();
    if (st.measuring) {
      const pts = st.measurePts.length >= 2 ? [] : st.measurePts.slice();
      pts.push(hit.point.clone());
      st.set({ measurePts: pts });
      return;
    }
    const ud = hit.object.userData;
    const fid = floorOf(hit.object);
    if (ud.kind === 'room') { st.set({ selected: ud.room }); return; }
    // furniture / slab / stair hits pick the room underneath; walls & site clear the selection
    const n = hit.face?.normal;
    if (fid && n && Math.abs(n.y) > 0.5) {
      const r = roomAt(hit.point, fid);
      st.set({ selected: r });
      return;
    }
    st.set({ selected: null });
  };

  return (
    <group onClick={onClick}>
      {building.floors.map((fb) => (
        <Floor key={fb.id} fb={fb} visible={vis.has(fb.id)} />
      ))}
      <Site />
    </group>
  );
}
