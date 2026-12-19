import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { building } from '../model';
import { touchInput, useStore } from '../store';
import { EYE, makeWorld, RUN, WALK, type Body } from './walkPhysics';

export const walkApi: {
  lock: () => void;
  respawn: () => void;
  /** Debug / screenshots: place the walker (world metres; feet = floor height under the feet; yaw/pitch in radians). */
  teleport: (x: number, z: number, feet: number, yaw?: number, pitch?: number) => void;
} = { lock: () => {}, respawn: () => {}, teleport: () => {} };

export const isTouch = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

export function WalkControls() {
  const { camera, gl } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const body = useRef<Body>({ x: 0, z: 0, feet: 0, vy: 0 });
  const euler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const world = useMemo(() => makeWorld(building), []);
  const lastFloor = useRef<string | null>(null);

  const respawn = () => {
    const s = building.spawn;
    body.current = { x: s.pos.x, z: s.pos.z, feet: s.pos.y, vy: 0 };
    camera.position.set(s.pos.x, s.pos.y + EYE, s.pos.z);
    euler.current.set(0, s.yaw, 0);
    camera.quaternion.setFromEuler(euler.current);
  };

  useEffect(() => {
    const pcam = camera as THREE.PerspectiveCamera;
    const prevFov = pcam.fov, prevNear = pcam.near;
    pcam.fov = 70; pcam.near = 0.05; pcam.updateProjectionMatrix();
    respawn();
    const controls = new PointerLockControls(camera, gl.domElement);
    const onLock = () => useStore.getState().set({ locked: true });
    const onUnlock = () => useStore.getState().set({ locked: false });
    // pointer lock can be refused (embedded iframes, some browsers) → fall back to drag-to-look
    const fallback = () => useStore.getState().set({ locked: true, dragLook: true });
    document.addEventListener('pointerlockerror', fallback);
    controls.addEventListener('lock', onLock);
    controls.addEventListener('unlock', onUnlock);
    walkApi.lock = () => {
      if (isTouch()) { useStore.getState().set({ locked: true }); return; }
      try {
        // request lock ourselves so a refusal is caught (controls react to pointerlockchange)
        const p = gl.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        p?.catch?.(fallback);
        setTimeout(() => { if (!document.pointerLockElement && !useStore.getState().locked) fallback(); }, 400);
      } catch { fallback(); }
    };
    walkApi.respawn = respawn;
    walkApi.teleport = (x, z, feet, yaw = 0, pitch = 0) => {
      body.current = { x, z, feet, vy: 0 };
      camera.position.set(x, feet + EYE, z);
      euler.current.set(pitch, yaw, 0);
      camera.quaternion.setFromEuler(euler.current);
    };
    const kd = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      if (e.code === 'Escape' && useStore.getState().dragLook) useStore.getState().set({ locked: false, dragLook: false });
      if (useStore.getState().locked && e.code.startsWith('Arrow')) e.preventDefault();
    };
    const ku = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    const blur = () => { keys.current = {}; };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    return () => {
      controls.removeEventListener('lock', onLock);
      controls.removeEventListener('unlock', onUnlock);
      document.removeEventListener('pointerlockerror', fallback);
      controls.unlock();
      controls.dispose();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
      pcam.fov = prevFov; pcam.near = prevNear; pcam.updateProjectionMatrix();
      useStore.getState().set({ locked: false, dragLook: false, currentWalkFloor: null });
      walkApi.lock = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const k = keys.current;
    if (touchInput.lookDX || touchInput.lookDY) {
      euler.current.setFromQuaternion(camera.quaternion);
      euler.current.y -= touchInput.lookDX * 0.005;
      euler.current.x = THREE.MathUtils.clamp(euler.current.x - touchInput.lookDY * 0.005, -1.4, 1.4);
      camera.quaternion.setFromEuler(euler.current);
      touchInput.lookDX = touchInput.lookDY = 0;
    }
    const active = useStore.getState().locked || isTouch();
    let fwd = 0, side = 0;
    if (active) {
      fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - touchInput.y;
      side = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + touchInput.x;
    }
    const len = Math.hypot(fwd, side);
    if (len > 1) { fwd /= len; side /= len; }
    const speed = k.ShiftLeft || k.ShiftRight ? RUN : WALK;
    const yaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const b = body.current;
    const ok = world.step(b, (fx * fwd + rx * side) * speed * dt, (fz * fwd + rz * side) * speed * dt, dt);
    if (!ok) { respawn(); return; }
    camera.position.set(b.x, b.feet + EYE, b.z);

    let cur: string | null = null;
    for (const fl of building.floors) if (b.feet >= fl.elevation - 0.35) cur = fl.id;
    if (cur !== lastFloor.current) {
      lastFloor.current = cur;
      useStore.getState().set({ currentWalkFloor: cur });
    }
  });

  return null;
}
