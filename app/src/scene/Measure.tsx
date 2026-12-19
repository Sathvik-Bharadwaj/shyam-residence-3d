import { Html, Line } from '@react-three/drei';
import { useStore } from '../store';
import { ftIn, K } from '../units';

export function Measure() {
  const pts = useStore((s) => s.measurePts);
  const measuring = useStore((s) => s.measuring);
  if (!measuring && pts.length === 0) return null;
  const d = pts.length === 2 ? pts[0].distanceTo(pts[1]) : 0;
  const mid = pts.length === 2 ? pts[0].clone().add(pts[1]).multiplyScalar(0.5) : null;
  return (
    <group>
      {pts.map((p, i) => (
        <mesh key={i} position={p} renderOrder={999}>
          <sphereGeometry args={[0.05, 12, 8]} />
          <meshBasicMaterial color="#e5484d" depthTest={false} />
        </mesh>
      ))}
      {pts.length === 2 && (
        <>
          <Line points={[pts[0], pts[1]]} color="#e5484d" lineWidth={2.5} depthTest={false} renderOrder={998} />
          <Html position={mid!} center zIndexRange={[40, 30]} style={{ pointerEvents: 'none' }}>
            <div className="measure-label">
              {ftIn(d / K)} <small>{d.toFixed(3)} m</small>
            </div>
          </Html>
        </>
      )}
    </group>
  );
}
