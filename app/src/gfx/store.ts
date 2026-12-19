// Graphics settings (GFX layer). Small zustand store, separate from the app store.
import { create } from 'zustand';

export type Quality = 'auto' | 'high' | 'medium' | 'low';
export type Tier = 'high' | 'medium' | 'low';
export type TimeOfDay = 'day' | 'evening' | 'night';

interface GfxState {
  quality: Quality;        // what the user picked
  tier: Tier;              // what is actually running (Auto resolves to one of these)
  time: TimeOfDay;
  ready: boolean;          // sky + first frames are in
  set: (p: Partial<GfxState>) => void;
}

const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const saved = (() => {
  try { return (localStorage.getItem('gfx.quality') as Quality | null) ?? 'auto'; } catch { return 'auto' as Quality; }
})();
const url = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const urlQ = url.get('q') as Quality | null;
const urlT = url.get('time') as TimeOfDay | null;
const quality: Quality = urlQ && ['auto', 'high', 'medium', 'low'].includes(urlQ) ? urlQ : saved;

/** Discrete / high-end GPUs start Auto at High; integrated ones (incl. base Apple silicon) start at Medium and stay there
 *  unless the user picks High — at High the retina-resolution MSAA + AO pass costs them more than a frame. */
export const strongGpu = (() => {
  try {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') ?? c.getContext('webgl');
    const ext = g?.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext && g ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '');
    g?.getExtension('WEBGL_lose_context')?.loseContext();
    return /NVIDIA|GeForce|RTX|Radeon (RX|Pro)|Arc\(TM\) A|Apple M\d+ (Pro|Max|Ultra)/i.test(name);
  } catch { return false; }
})();
export const autoStart = (): Tier => (coarse || !strongGpu ? 'medium' : 'high');

export const useGfx = create<GfxState>((set) => ({
  quality,
  tier: quality === 'auto' ? autoStart() : quality,
  time: urlT && ['day', 'evening', 'night'].includes(urlT) ? urlT : 'day',
  ready: false,
  set: (p) => set(p),
}));

export function setQuality(q: Quality) {
  try { localStorage.setItem('gfx.quality', q); } catch { /* private mode */ }
  useGfx.setState({ quality: q, tier: q === 'auto' ? autoStart() : q });
}

/** Per-tier render budget. */
export const TIERS: Record<Tier, {
  dpr: number; shadowNear: number; shadowFar: number; shadowSky: number; msaa: number; post: boolean;
  ao: 'off' | 'low' | 'medium' | 'high'; aoHalf: boolean; bloom: boolean; aniso: number; shadowEvery: number;
}> = {
  high:   { dpr: 1.5,  shadowNear: 4096, shadowFar: 2048, shadowSky: 1024, msaa: 4, post: true,  ao: 'medium', aoHalf: true, bloom: true,  aniso: 16, shadowEvery: 2 },
  medium: { dpr: 1,    shadowNear: 2048, shadowFar: 1024, shadowSky: 512,  msaa: 0, post: true,  ao: 'low',    aoHalf: true, bloom: true,  aniso: 8,  shadowEvery: 4 },
  low:    { dpr: 1,    shadowNear: 1024, shadowFar: 512,  shadowSky: 256,  msaa: 0, post: false, ao: 'off',    aoHalf: true, bloom: false, aniso: 4,  shadowEvery: 10 },
};
