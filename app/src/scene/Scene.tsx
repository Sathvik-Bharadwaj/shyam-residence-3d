import { useEffect, useMemo, useRef, type ElementRef } from 'react';
import { OrbitControls, Sky } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { building } from '../model';
import { compassRef, useStore } from '../store';
import { Building } from './Building';
import { Measure } from './Measure';
import { WalkControls } from './WalkControls';
import { DebugHook } from './DebugHook';

const c = building.bounds.center;
const size = building.bounds.max.clone().sub(building.bounds.min);
const R = Math.max(size.x, size.y, size.z);

// sun from the south-east, high (Bengaluru, ~13° N): plan South = +Z, East = +X
const SUN_DIR = new THREE.Vector3(0.55, 1.1, 0.75).normalize();

export const orbitApi: { home: () => void; top: () => void } = { home: () => {}, top: () => {} };

function Lights() {
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => { const o = new THREE.Object3D(); o.position.copy(c); return o; }, []);
  useEffect(() => {
    if (light.current) light.current.target = target;
  }, [target]);
  const pos = c.clone().add(SUN_DIR.clone().multiplyScalar(R * 2.2));
  const half = R * 0.95;
  return (
    <>
      <hemisphereLight args={['#dfe9f5', '#a89c86', 0.85]} />
      <ambientLight intensity={0.15} />
      <directionalLight
        ref={light}
        position={pos}
        intensity={2.3}
        color="#fff4e2"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-half}
        shadow-camera-right={half}
        shadow-camera-top={half}
        shadow-camera-bottom={-half}
        shadow-camera-near={0.5}
        shadow-camera-far={R * 5}
        shadow-radius={4}
      />
      <primitive object={target} />
      <Sky distance={4500} sunPosition={SUN_DIR.clone().multiplyScalar(100)} turbidity={6} rayleigh={1.2} mieCoefficient={0.004} mieDirectionalG={0.8} />
    </>
  );
}

function Orbit() {
  const ref = useRef<ElementRef<typeof OrbitControls>>(null);
  const { camera } = useThree();
  useEffect(() => {
    const home = () => {
      // from the south-west (the two roads), elevated
      camera.position.set(c.x - R * 1.15, c.y + R * 0.8, c.z + R * 1.45);
      ref.current?.target.copy(c);
      ref.current?.update();
    };
    const top = () => {
      camera.position.set(c.x, c.y + R * 1.55, c.z + 0.01);
      ref.current?.target.copy(c);
      ref.current?.update();
    };
    orbitApi.home = home;
    orbitApi.top = top;
    home();
  }, [camera]);
  return (
    <OrbitControls
      ref={ref}
      makeDefault
      target={c}
      enableDamping
      dampingFactor={0.12}
      minDistance={1}
      maxDistance={R * 6}
      maxPolarAngle={Math.PI * 0.495}
      screenSpacePanning
    />
  );
}

function CompassDriver() {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    camera.getWorldDirection(v);
    const heading = Math.atan2(v.x, -v.z); // 0 = looking North (−Z)
    if (compassRef.el) compassRef.el.style.transform = `rotate(${(-heading * 180) / Math.PI}deg)`;
  });
  return null;
}

export function Scene() {
  const mode = useStore((s) => s.mode);
  return (
    <>
      <Lights />
      <Building />
      <Measure />
      {mode === 'orbit' ? <Orbit /> : <WalkControls />}
      <CompassDriver />
      <DebugHook />
    </>
  );
}
