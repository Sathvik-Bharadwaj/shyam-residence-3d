// Low-poly parametric furniture. Local frame (inches): x along w, y along d, z up, origin at item centre on the floor.
// Convention: the "back" of an item (sofa back, bed headboard, WC cistern, fridge/wardrobe back) is at local +y (d/2).
import * as THREE from 'three';
import type { Furniture } from '../types';
import { K } from '../units';

export type PartSink = (matKey: string, g: THREE.BufferGeometry) => void;
/** Receives simple solid proxies (boxes, world metres) for walk-mode collision. */
export type CollideSink = (g: THREE.BufferGeometry) => void;

export function addFurniture(item: Furniture, elevIn: number, sink: PartSink, _collide?: CollideSink): boolean {
  const rot = ((item.rot ?? 0) * Math.PI) / 180;
  const base = new THREE.Matrix4().makeRotationY(rot).setPosition(item.x * K, elevIn * K, -item.y * K);
  const W = item.w, D = item.d;

  const place = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    g.applyMatrix4(new THREE.Matrix4().setPosition(x * K, z * K, -y * K));
    g.applyMatrix4(base);
    return g;
  };
  /** box: centre x,y (local), from z0, size sx (x) × sy (y) × sz (z) */
  const b = (key: string, x: number, y: number, z0: number, sx: number, sy: number, sz: number) =>
    sink(key, place(new THREE.BoxGeometry(sx * K, sz * K, sy * K), x, y, z0 + sz / 2));
  /** vertical cylinder */
  const cyl = (key: string, x: number, y: number, z0: number, r: number, h: number, seg = 10, r2?: number) =>
    sink(key, place(new THREE.CylinderGeometry((r2 ?? r) * K, r * K, h * K, seg), x, y, z0 + h / 2));
  const blob = (key: string, x: number, y: number, zc: number, r: number, sy = 1) => {
    const g = new THREE.IcosahedronGeometry(r * K, 1);
    g.scale(1, sy, 1);
    sink(key, place(g, x, y, zc));
  };

  switch (item.type) {
    case 'car': {
      // long axis = larger of w/d
      const along = D >= W ? 'y' : 'x';
      const len = Math.max(W, D), wid = Math.min(W, D);
      const B = (key: string, a: number, c: number, z0: number, sl: number, sw: number, sz: number) =>
        along === 'y' ? b(key, c, a, z0, sw, sl, sz) : b(key, a, c, z0, sl, sw, sz);
      B('carBody', 0, 0, 10, len, wid, 22);
      B('carGlass', -len * 0.04, 0, 32, len * 0.5, wid * 0.86, 15);
      B('carBody', -len * 0.04, 0, 46.5, len * 0.44, wid * 0.82, 2.5);
      const r = 12.5;
      for (const sa of [-1, 1]) for (const sc of [-1, 1]) {
        const a = sa * len * 0.32, c = sc * (wid / 2 - 4);
        if (along === 'y') {
          const g = new THREE.CylinderGeometry(r * K, r * K, 8 * K, 12); g.rotateZ(Math.PI / 2);
          sink('tyre', place(g, c, a, r));
        } else {
          const g = new THREE.CylinderGeometry(r * K, r * K, 8 * K, 12); g.rotateX(Math.PI / 2);
          sink('tyre', place(g, a, c, r));
        }
      }
      return true;
    }
    case 'bed': {
      b('wood', 0, 0, 0, W, D, 14);
      b('fabricWhite', 0, -1, 14, W - 2, D - 4, 8);
      b('wood', 0, D / 2 - 1.5, 0, W, 3, 40); // headboard
      const pw = Math.min(26, (W - 10) / 2);
      for (const s of W > 50 ? [-1, 1] : [0]) b('fabricWhite', s * (pw / 2 + 2), D / 2 - 11, 22, pw, 14, 5);
      b('fabricAccent', 0, -D / 2 + D * 0.18, 22, W - 1, D * 0.32, 1.5);
      return true;
    }
    case 'sofa': {
      const arm = Math.min(8, W * 0.12);
      b('fabric', 0, -2, 0, W - 2 * arm, D - 8, 17);
      b('fabric', 0, D / 2 - 4, 0, W, 8, 32);
      b('fabric', -W / 2 + arm / 2, 0, 0, arm, D, 24);
      b('fabric', W / 2 - arm / 2, 0, 0, arm, D, 24);
      return true;
    }
    case 'tv_unit': {
      b('woodDark', 0, 0, 4, W, D, 16);
      b('metalDark', 0, D / 2 - 2, 20, W * 0.7, 1.5, W * 0.7 * 0.56);
      return true;
    }
    case 'dining': {
      const z = 29;
      b('wood', 0, 0, z - 1.5, W, D, 1.5);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) b('woodDark', sx * (W / 2 - 3), sy * (D / 2 - 3), 0, 2, 2, z - 1.5);
      const long = W >= D ? 'x' : 'y';
      const L = Math.max(W, D), S = Math.min(W, D);
      const n = Math.max(1, Math.floor(L / 24));
      for (let i = 0; i < n; i++) {
        const a = -L / 2 + (L / n) * (i + 0.5);
        for (const s of [-1, 1]) {
          const c = s * (S / 2 + 6);
          const [cx, cy] = long === 'x' ? [a, c] : [c, a];
          b('woodDark', cx, cy, 0, 16, 16, 17);
          const [bx, by, bsx, bsy] = long === 'x' ? [a, c + s * 7, 16, 2] : [c + s * 7, a, 2, 16];
          b('woodDark', bx, by, 17, bsx, bsy, 16);
        }
      }
      return true;
    }
    case 'kitchen_counter': {
      b('cabinet', 0, 0, 4, W, D, 30);
      b('woodDark', 0, 0, 0, W - 2, D - 3, 4);
      b('granite', 0, 0, 34, W + 1, D + 1, 1.5);
      return true;
    }
    case 'fridge': {
      b('appliance', 0, 0, 0, W, D, Math.max(item.h ?? 68, 40));
      b('metalDark', -W / 2 + 3, -D / 2 - 0.5, 30, 1, 1, 18);
      return true;
    }
    case 'wc': {
      b('ceramic', 0, D / 2 - 4, 14, Math.min(W, 16), 7, 15); // cistern at back
      cyl('ceramic', 0, -2, 0, Math.min(W, 15) / 2 - 1, 15, 14, Math.min(W, 15) / 2);
      b('ceramic', 0, 2, 15, Math.min(W, 15) - 1, D - 9, 1);
      return true;
    }
    case 'basin': {
      cyl('ceramic', 0, D / 4, 0, 3.5, 28, 10);
      b('ceramic', 0, 0, 28, W, D, 6);
      b('metal', 0, D / 2 - 3, 34, 1.5, 1.5, 5);
      return true;
    }
    case 'wardrobe': {
      const h = item.h ?? 84;
      b('woodLight', 0, 0, 0, W, D, h);
      const n = Math.max(2, Math.round(W / 22));
      for (let i = 1; i < n; i++) b('woodDark', -W / 2 + (W / n) * i, -D / 2 - 0.2, 2, 0.4, 0.4, h - 4);
      return true;
    }
    case 'desk': {
      b('woodLight', 0, 0, 28.5, W, D, 1.5);
      b('woodLight', -W / 2 + 1, 0, 0, 2, D, 28.5);
      b('woodLight', W / 2 - 1, 0, 0, 2, D, 28.5);
      b('fabric', 0, -D / 2 - 8, 0, 18, 18, 18);
      b('fabric', 0, -D / 2 - 16, 18, 18, 2, 16);
      return true;
    }
    case 'plant': {
      const r = Math.min(W, D) / 2;
      cyl('pot', 0, 0, 0, r * 0.55, r * 0.9, 10, r * 0.7);
      blob('leaf', 0, 0, r * 0.9 + r * 0.9, r, 1.3);
      return true;
    }
    case 'tree': {
      const r = Math.max(W, D) / 2;
      const h = item.h ?? Math.max(120, r * 3.2);
      cyl('trunk', 0, 0, 0, Math.max(3, r * 0.08), h * 0.55, 8);
      blob('leaf', 0, 0, h * 0.62, r * 0.85, 1.1);
      blob('leaf', r * 0.3, r * 0.2, h * 0.78, r * 0.6, 1);
      blob('leaf', -r * 0.25, -r * 0.2, h * 0.72, r * 0.55, 1);
      return true;
    }
    default:
      b('cabinet', 0, 0, 0, W, D, item.h ?? 30);
      return false;
  }
}
