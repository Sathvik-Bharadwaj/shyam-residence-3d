// Debug handle for automated screenshots / tests (scripts/shot.mjs). Exposes window.__dbg.
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { building } from '../model';
import { useStore } from '../store';
import { walkApi } from './WalkControls';

export function DebugHook() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const dbg = {
      THREE, building, store: useStore, walk: walkApi, three: get,
      /** Orbit mode: put the camera at `pos` looking at `look` (world metres). */
      setCam(pos: [number, number, number], look: [number, number, number]) {
        const { camera, controls, invalidate } = get();
        camera.position.set(...pos);
        const c = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null;
        if (c?.target) { c.target.set(...look); c.update?.(); } else camera.lookAt(...look);
        invalidate();
      },
      frames: 0,
    };
    (window as unknown as { __dbg: typeof dbg }).__dbg = dbg;
    let raf = 0;
    const tick = () => { dbg.frames++; raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [get]);
  return null;
}
