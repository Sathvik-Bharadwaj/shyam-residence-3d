import { useEffect, useMemo, useRef, type ElementRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { building } from '../model';
import { compassRef, useStore } from '../store';
import { Building } from './Building';
import { Measure } from './Measure';
import { WalkControls } from './WalkControls';
import { DebugHook } from './DebugHook';
import { Lighting } from '../gfx/Lighting';
import { Renderer } from '../gfx/Renderer';
import { Lamps } from '../gfx/Lamps';
import { TRUE_NORTH_DEG } from '../context';

const c = building.bounds.center;
const size = building.bounds.max.clone().sub(building.bounds.min);
const R = Math.max(size.x, size.y, size.z);

export const orbitApi: { home: () => void; top: () => void } = { home: () => {}, top: () => {} };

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
      maxDistance={650}
      maxPolarAngle={Math.PI * 0.495}
      screenSpacePanning
    />
  );
}

function CompassDriver() {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    camera.getWorldDirection(v);
    const heading = Math.atan2(v.x, -v.z); // 0 = looking plan North (−Z)
    // the N arrow shows TRUE north: plan North is rotated from it by TRUE_NORTH_DEG (see context/index.ts)
    if (compassRef.el) compassRef.el.style.transform = `rotate(${(-heading * 180) / Math.PI + TRUE_NORTH_DEG}deg)`;
  });
  return null;
}

export function Scene() {
  const mode = useStore((s) => s.mode);
  return (
    <>
      <Lighting />
      <Lamps />
      <Building />
      <Measure />
      {mode === 'orbit' ? <Orbit /> : <WalkControls />}
      <CompassDriver />
      <DebugHook />
      <Renderer />
    </>
  );
}
