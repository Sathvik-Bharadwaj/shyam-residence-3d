// Site & surroundings (everything outside the house itself).
import { Html } from '@react-three/drei';
import { building } from '../model';
import { useStore } from '../store';
import { Merged } from './Building';

export function Site() {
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
