import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { Scene } from './scene/Scene';
import { UI } from './ui/UI';
import { useStore } from './store';

export function App() {
  const measuring = useStore((s) => s.measuring);
  return (
    <div className={`app ${measuring ? 'measuring' : ''}`}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 50, near: 0.1, far: 3000, position: [-20, 15, 25] }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
      >
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
      <UI />
    </div>
  );
}
