import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Scene } from './scene/Scene';
import { UI } from './ui/UI';
import { useStore } from './store';
import './gfx/gfx.css';

export function App() {
  const measuring = useStore((s) => s.measuring);
  return (
    <div className={`app ${measuring ? 'measuring' : ''}`}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 50, near: 0.1, far: 1600, position: [-20, 15, 25] }}
        gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
      >
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
      <UI />
    </div>
  );
}
