// React wrapper: the real neighbourhood around the house (see scene.ts for what is in it).
import { useEffect, useMemo } from 'react';
import { buildContextScene } from './scene';
import { CONTEXT_ATTRIBUTION } from './index';

const noRaycast = () => null;

export function ContextScene() {
  const scene = useMemo(() => buildContextScene(), []);
  // small data-attribution line (plain DOM so it does not depend on the app's UI components)
  useEffect(() => {
    const el = document.createElement('div');
    el.textContent = CONTEXT_ATTRIBUTION;
    el.style.cssText = 'position:fixed;right:8px;bottom:4px;z-index:5;font:10px/1.2 system-ui,sans-serif;color:rgba(255,255,255,.72);text-shadow:0 0 3px rgba(0,0,0,.8);pointer-events:none;user-select:none';
    document.body.appendChild(el);
    return () => el.remove();
  }, []);
  return (
    <group name="context">
      {scene.meshes.map((m) => (
        <mesh
          key={m.key}
          name={`ctx-${m.key}`}
          geometry={m.geometry}
          material={m.material}
          castShadow={m.cast}
          receiveShadow={m.receive}
          customDepthMaterial={m.depth}
          raycast={m.pick ? undefined : noRaycast}
          userData={{ kind: 'context' }}
        />
      ))}
    </group>
  );
}
