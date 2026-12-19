// Site & surroundings (everything outside the house itself).
// showContext on  → the real neighbourhood (src/context): streets, neighbouring buildings, trees, poles, parked vehicles, skyline.
// showContext off → a neutral ground with just the two adjoining road strips from the drawing.
import { Html } from '@react-three/drei';
import { building } from '../model';
import { useStore } from '../store';
import { Merged } from './Building';
import { ContextScene } from '../context/ContextScene';

/** Street names (OpenStreetMap) of the two roads the plot faces, placed on the carriageways. */
const STREET_LABELS: { text: string; pos: [number, number, number] }[] = [
  { text: '3RD MAIN ROAD · WEST', pos: [-5.4, 0.1, -6] },
  { text: '3RD CROSS ROAD · SOUTH', pos: [5.2, 0.1, 4.5] },
];

export function Site() {
  const showLabels = useStore((s) => s.showLabels);
  const mode = useStore((s) => s.mode);
  const showContext = useStore((s) => s.showContext);
  const labels = showContext ? STREET_LABELS : building.roadLabels;
  return (
    <group>
      {showContext ? (
        <ContextScene />
      ) : (
        <>
          <Merged geoms={building.site} cast={false} />
          <mesh rotation-x={-Math.PI / 2} position={[building.bounds.center.x, -0.06, building.bounds.center.z]} receiveShadow>
            <circleGeometry args={[400, 48]} />
            <meshStandardMaterial color="#b9b6ad" roughness={1} />
          </mesh>
        </>
      )}
      {showLabels && mode === 'orbit' &&
        labels.map((l, i) => (
          <Html key={i} position={l.pos} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className="road-label">{l.text}</div>
          </Html>
        ))}
    </group>
  );
}
