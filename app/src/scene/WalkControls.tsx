import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { building } from '../model';
import { touchInput, useStore } from '../store';
import { K, pointInPoly } from '../units';
import { EYE, makeBody, RUN, WALK, type Body } from './walkPhysics';
import { player, sim, useHud, walkActions, WALK_LIMIT } from './interact/sim';
import type { OpState } from './interact/ops';

export const walkApi: {
  lock: () => void;
  respawn: () => void;
  /** Debug / screenshots: place the walker (world metres; feet = floor height under the feet; yaw/pitch in radians). */
  teleport: (x: number, z: number, feet: number, yaw?: number, pitch?: number) => void;
  /** The walker's physics body (null in orbit mode). */
  getBody: () => Body | null;
  /** Same as pressing E. */
  interact: () => void;
  /** The simulation (doors, lift, physics world) — for tests / screenshots, e.g. walk.sim.ops.byId.get('first:o_md'). */
  sim: typeof sim;
} = { lock: () => {}, respawn: () => {}, teleport: () => {}, getBody: () => player.body, interact: () => {}, sim };

export const isTouch = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

const REACH = 2.3; // m — how far an operable part can be used from

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s(/.-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
function roomLabel(name: string) {
  const n = name.replace(/^A\.\s*TOILET/i, 'Attached toilet').replace(/\s*\(.*\)\s*$/, '');
  return titleCase(n).replace(/^Attached Toilet/, 'Attached toilet');
}

/** Unity-style critically damped smoothing. */
function smoothDamp(cur: number, target: number, vel: { v: number }, smoothTime: number, dt: number) {
  const omega = 2 / smoothTime, x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel.v + omega * change) * dt;
  vel.v = (vel.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

function promptFor(op: OpState): { prompt: string; hint: string | null } {
  const lift = sim.lift;
  if (op.def.kind === 'lift' && lift) {
    const k = lift.def.floors.findIndex((f) => f.doorId === op.def.id);
    if (lift.phase === 'moving' || lift.phase === 'closing') return { prompt: lift.dest === k ? 'Lift is on its way' : 'Call lift', hint: null };
    if (lift.at !== k) return { prompt: 'Call lift', hint: null };
    return { prompt: op.isOpen ? 'Close lift doors' : 'Open lift', hint: null };
  }
  const verb = op.isOpen ? 'Close' : 'Open';
  return { prompt: `${verb} ${op.def.label}`, hint: op.blocked ? 'Step back — it needs room to move' : null };
}

export function WalkControls() {
  const { camera, gl } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const body = useRef<Body>(makeBody());
  const euler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const vel = useRef({ x: 0, z: 0 });
  const eye = useRef({ y: EYE, v: { v: 0 }, bob: 0, phase: 0 });
  const hudTick = useRef(0);
  const lastHud = useRef({ prompt: '' as string | null, hint: '' as string | null, floor: '', room: '', lift: '' as string | null, floorId: '' as string | null });
  const tmp = useRef({ dir: new THREE.Vector3(), pos: new THREE.Vector3() });

  const setView = (yaw: number, pitch: number) => {
    euler.current.set(pitch, yaw, 0);
    camera.quaternion.setFromEuler(euler.current);
  };
  const snapCamera = () => {
    const b = body.current;
    eye.current.y = b.feet + EYE; eye.current.v.v = 0;
    vel.current.x = vel.current.z = 0;
    camera.position.set(b.x, eye.current.y, b.z);
  };
  const respawn = () => {
    const s = building.spawn;
    sim.refresh();
    sim.world.place(body.current, s.pos.x, s.pos.z, sim.world.groundPlane);
    setView(s.yaw, s.pitch ?? 0);
    snapCamera();
  };

  const interact = () => {
    const st = useStore.getState();
    if (st.mode !== 'walk') return;
    const hud = useHud.getState();
    if (hud.liftPanel) { hud.set({ liftPanel: false }); return; }
    const lift = sim.lift;
    if (lift && lift.contains(body.current)) {
      if (lift.phase !== 'moving') hud.set({ liftPanel: true });
      return;
    }
    const t = player.target;
    if (t) sim.use(t, body.current);
  };
  const liftGo = (k: number) => {
    const lift = sim.lift;
    useHud.getState().set({ liftPanel: false });
    if (!lift) return;
    if (k === lift.at && lift.phase !== 'moving') lift.openDoors();
    else lift.request(k);
  };

  useEffect(() => {
    const pcam = camera as THREE.PerspectiveCamera;
    const prevFov = pcam.fov, prevNear = pcam.near;
    pcam.fov = 68; pcam.near = 0.05; pcam.updateProjectionMatrix();
    player.body = body.current;
    respawn();
    const controls = new PointerLockControls(camera, gl.domElement);
    const onLock = () => useStore.getState().set({ locked: true });
    const onUnlock = () => { useStore.getState().set({ locked: false }); keys.current = {}; };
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
      const b = body.current;
      b.x = x; b.z = z; b.feet = feet; b.vy = 0; b.grounded = true;
      setView(yaw, pitch);
      snapCamera();
      // a teleport counts as "started": no start card over the view (automated screenshots, deep links)
      const st = useStore.getState();
      if (!st.locked && !isTouch()) st.set({ locked: true, dragLook: true });
    };
    walkApi.interact = interact;
    walkActions.interact = interact;
    walkActions.liftGo = liftGo;

    const LIFT_KEYS: Record<string, string> = { KeyG: 'G', Digit0: 'G', Numpad0: 'G', Digit1: '1', Numpad1: '1', Digit2: '2', Numpad2: '2', KeyT: 'T', Digit3: 'T', Numpad3: 'T' };
    const kd = (e: KeyboardEvent) => {
      if (e.repeat) { if (useStore.getState().locked && e.code.startsWith('Arrow')) e.preventDefault(); return; }
      keys.current[e.code] = true;
      const st = useStore.getState();
      const hud = useHud.getState();
      if (e.code === 'Escape') {
        if (hud.liftPanel) hud.set({ liftPanel: false });
        if (st.dragLook) st.set({ locked: false, dragLook: false });
      }
      const activeNow = st.locked || isTouch();
      if (!activeNow) return;
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (hud.liftPanel && LIFT_KEYS[e.code] && sim.lift) {
        const k = sim.lift.def.floors.findIndex((f) => f.short === LIFT_KEYS[e.code]);
        if (k >= 0) liftGo(k);
        return;
      }
      if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'Enter') interact();
      else if (e.code === 'KeyM') hud.set({ minimap: !hud.minimap });
      else if (e.code === 'KeyH') hud.set({ legend: !hud.legend });
      else if (e.code === 'KeyB') hud.set({ headBob: !hud.headBob });
    };
    const ku = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    const blur = () => { keys.current = {}; };
    const md = (e: MouseEvent) => { if (e.button === 0 && document.pointerLockElement === gl.domElement) interact(); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    gl.domElement.addEventListener('mousedown', md);
    return () => {
      controls.removeEventListener('lock', onLock);
      controls.removeEventListener('unlock', onUnlock);
      document.removeEventListener('pointerlockerror', fallback);
      controls.unlock();
      controls.dispose();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
      gl.domElement.removeEventListener('mousedown', md);
      pcam.fov = prevFov; pcam.near = prevNear; pcam.updateProjectionMatrix();
      player.body = null; player.target = null;
      useStore.getState().set({ locked: false, dragLook: false, currentWalkFloor: null });
      useHud.getState().set({ prompt: null, hint: null, liftPanel: false, liftStatus: null });
      walkApi.lock = () => {};
      walkApi.interact = () => {};
      walkActions.interact = () => {};
      walkActions.liftGo = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    if (dt <= 0) return;
    const k = keys.current;
    if (touchInput.lookDX || touchInput.lookDY) {
      euler.current.setFromQuaternion(camera.quaternion);
      euler.current.y -= touchInput.lookDX * 0.005;
      euler.current.x = THREE.MathUtils.clamp(euler.current.x - touchInput.lookDY * 0.005, -1.4, 1.4);
      camera.quaternion.setFromEuler(euler.current);
      touchInput.lookDX = touchInput.lookDY = 0;
    }
    const hudNow = useHud.getState();
    const active = (useStore.getState().locked || isTouch()) && !hudNow.liftPanel;
    let fwd = 0, side = 0;
    if (active) {
      fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - touchInput.y;
      side = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + touchInput.x;
    }
    const len = Math.hypot(fwd, side);
    if (len > 1) { fwd /= len; side /= len; }
    const speed = k.ShiftLeft || k.ShiftRight ? RUN : WALK;
    euler.current.setFromQuaternion(camera.quaternion, 'YXZ');
    const yaw = euler.current.y;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    // ease the velocity towards the wanted one (quick to start, a touch quicker to stop)
    const wx = (fx * fwd + rx * side) * speed, wz = (fz * fwd + rz * side) * speed;
    const v = vel.current;
    const rate = len > 0.01 ? 9 : 12;
    const a = 1 - Math.exp(-rate * dt);
    v.x += (wx - v.x) * a; v.z += (wz - v.z) * a;
    if (len < 0.01 && v.x * v.x + v.z * v.z < 1e-4) { v.x = 0; v.z = 0; }

    const b = body.current;
    const px = b.x, pz = b.z;
    const ok = sim.world.step(b, v.x * dt, v.z * dt, dt);
    if (!ok) { respawn(); return; }
    // keep inside the modelled neighbourhood
    const r2 = b.x * b.x + b.z * b.z;
    if (r2 > WALK_LIMIT * WALK_LIMIT) { const s = WALK_LIMIT / Math.sqrt(r2); b.x *= s; b.z *= s; }
    // what was actually achieved becomes the velocity (so walls take away the blocked component)
    const ax = (b.x - px) / dt, az = (b.z - pz) / dt;
    const moved = Math.hypot(ax, az);
    if (moved < Math.hypot(v.x, v.z)) { v.x = ax; v.z = az; }

    // camera: eye height follows the feet smoothly (kerbs, thresholds); stairs are ramps for the feet already
    const e = eye.current;
    const target = b.feet + EYE;
    e.y = Math.abs(target - e.y) > 1.2 ? target : smoothDamp(e.y, target, e.v, 0.075, dt);
    let bob = 0;
    if (hudNow.headBob && b.grounded) {
      e.phase += moved * dt * (Math.PI * 2 / 1.5);
      const amp = Math.min(1, moved / WALK) * 0.012;
      bob = Math.sin(e.phase) * amp;
    }
    e.bob += (bob - e.bob) * Math.min(1, dt * 12);
    camera.position.set(b.x, e.y + e.bob, b.z);
    player.yaw = yaw;

    // what are we looking at?
    const t = tmp.current;
    camera.getWorldDirection(t.dir);
    t.pos.copy(camera.position);
    let target2: OpState | null = null;
    const hit = sim.ops.pick(t.pos.x, t.pos.y, t.pos.z, t.dir.x, t.dir.y, t.dir.z, REACH);
    if (hit) {
      const wall = sim.world.raycast(t.pos, t.dir, hit.dist + 0.05);
      if (wall >= hit.dist - 0.15) target2 = hit.op;
    }
    player.target = target2;

    // HUD (only touches React state when something changed)
    const lh = lastHud.current;
    const lift = sim.lift;
    const inLift = !!lift && lift.contains(b);
    let prompt: string | null = null, hint: string | null = null;
    if (inLift && lift) {
      if (lift.phase !== 'moving') prompt = 'Choose floor';
    } else if (target2) ({ prompt, hint } = promptFor(target2));
    let liftStatus: string | null = null;
    if (lift && (inLift || (target2 && target2.def.kind === 'lift'))) {
      if (lift.phase === 'moving') {
        const d = lift.def.floors[lift.dest];
        liftStatus = `Lift ${d.y > lift.y ? '▲' : '▼'} ${d.name}`;
      }
    }
    if (hudNow.liftPanel && (!inLift || lift?.phase === 'moving')) hudNow.set({ liftPanel: false });
    if (prompt !== lh.prompt || hint !== lh.hint || liftStatus !== lh.lift) {
      lh.prompt = prompt; lh.hint = hint; lh.lift = liftStatus;
      hudNow.set({ prompt, hint, liftStatus });
    }
    if (++hudTick.current % 8 === 0) {
      let fl = building.floors[0];
      for (const f of building.floors) if (b.feet >= f.elevation - 0.45) fl = f;
      const X = b.x / K, Y = -b.z / K;
      let floorName = fl?.name ?? '', room = '';
      const plot = building.floors[0]?.data.site?.plot ?? building.floors[0]?.data.slab?.poly;
      const onStair = fl && Math.abs(b.feet - fl.elevation) > 0.12 && !inLift;
      if (inLift) room = 'Lift';
      else if (fl) {
        const r = fl.rooms.find((q) => pointInPoly(X, Y, q.room.poly));
        if (r) room = roomLabel(r.room.name);
      }
      if (onStair) room = 'Staircase';
      if (!room && fl === building.floors[0] && plot && !pointInPoly(X, Y, plot)) {
        floorName = 'Outside';
        const road = (building.floors[0].data.site?.roads ?? []).find((q) => pointInPoly(X, Y, q.poly));
        room = road?.name ? titleCase(road.name.replace(/\s*BY\s*/i, ' ')) : 'Street';
      }
      const fid = fl?.id ?? null;
      if (fid !== lh.floorId) { lh.floorId = fid; useStore.getState().set({ currentWalkFloor: fid }); }
      if (floorName !== lh.floor || room !== lh.room) {
        lh.floor = floorName; lh.room = room;
        hudNow.set({ floorName, roomName: room });
      }
    }
  });

  return null;
}
