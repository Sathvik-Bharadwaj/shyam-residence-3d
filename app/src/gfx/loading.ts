// Loading state (GFX layer): the static overlay in index.html stays up until the sky, the image-based light and the
// texture sets are in and a few frames have been drawn, so nothing pops in on screen.
import * as THREE from 'three';
import { useGfx } from './store';

let pending = 0;
let started = 0;
let finished = 0;
let frames = 0;
let hidden = false;
const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

const mgr = THREE.DefaultLoadingManager;
let mgrBusy = false;
const prevStart = mgr.onStart, prevLoad = mgr.onLoad, prevProgress = mgr.onProgress;
mgr.onStart = (...a) => { mgrBusy = true; prevStart?.(...a); };
mgr.onProgress = (url, loaded, total) => { setBar(total ? loaded / total : 0); prevProgress?.(url, loaded, total); };
mgr.onLoad = () => { mgrBusy = false; prevLoad?.(); };

function setBar(f: number) {
  const el = typeof document !== 'undefined' ? document.getElementById('boot-bar') : null;
  if (el) el.style.transform = `scaleX(${Math.max(0.06, Math.min(1, f)).toFixed(3)})`;
}

function hide() {
  if (hidden) return;
  hidden = true;
  useGfx.setState({ ready: true });
  const el = document.getElementById('boot');
  if (!el) return;
  setBar(1);
  el.classList.add('done');
  window.setTimeout(() => el.remove(), 700);
}

export const loading = {
  /** register an async job; call the returned function when it has finished (or failed) */
  begin(_name: string) {
    pending++; started++;
    let closed = false;
    return () => { if (!closed) { closed = true; pending--; finished++; } };
  },
  /** called once per rendered frame */
  tick() {
    if (hidden) return;
    const waited = performance.now() - t0;
    if ((pending === 0 && !mgrBusy && started > 0) || waited > 20000) {
      if (++frames >= 4) hide();
    } else frames = 0;
  },
  get done() { return hidden; },
};
