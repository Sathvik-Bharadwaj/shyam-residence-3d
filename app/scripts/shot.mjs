// Headless screenshot of the running dev server (uses the locally installed Google Chrome).
//   node scripts/shot.mjs --url http://localhost:5173/ --out /abs/path.png
//        [--cam x,y,z --look x,y,z]            orbit camera (world metres: X east, Y up, Z = -north)
//        [--walk x,z,feet,yawDeg,pitchDeg]     walk mode at a position (yaw 0 = looking north, +yaw turns left/west)
//        [--set '{"floorMode":"cutaway","activeFloor":"first"}']   zustand store patch
//        [--eval 'js run in page after load']  [--wait ms] [--size 1280x800] [--fps]
import puppeteer from 'puppeteer-core';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes('--' + k);
const url = arg('url', 'http://localhost:5173/');
const out = arg('out');
const [W, H] = arg('size', '1280x800').split('x').map(Number);
if (!out) { console.error('--out required'); process.exit(1); }

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars', `--window-size=${W},${H}`],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window.__dbg && window.__dbg.frames > 5', { timeout: 60000 });
  const set = arg('set');
  if (set) await page.evaluate((p) => window.__dbg.store.getState().set(JSON.parse(p)), set);
  const walk = arg('walk');
  if (walk) {
    const [x, z, feet, yaw = 0, pitch = 0] = walk.split(',').map(Number);
    await page.evaluate(() => window.__dbg.store.getState().set({ mode: 'walk', floorMode: 'all' }));
    await new Promise((r) => setTimeout(r, 400));
    await page.evaluate((x, z, feet, yaw, pitch) => window.__dbg.walk.teleport(x, z, feet, (yaw * Math.PI) / 180, (pitch * Math.PI) / 180), x, z, feet, yaw, pitch);
  }
  const cam = arg('cam'), look = arg('look');
  if (cam && look) await page.evaluate((c, l) => window.__dbg.setCam(c, l), cam.split(',').map(Number), look.split(',').map(Number));
  const ev = arg('eval');
  if (ev) await page.evaluate(ev);
  await new Promise((r) => setTimeout(r, Number(arg('wait', 2500))));
  if (has('fps')) {
    const fps = await page.evaluate(() => new Promise((res) => { const f0 = window.__dbg.frames, t0 = performance.now(); setTimeout(() => res(((window.__dbg.frames - f0) * 1000) / (performance.now() - t0)), 2000); }));
    console.log('fps', fps.toFixed(1));
  }
  await page.screenshot({ path: out });
  console.log('saved', out);
  if (errors.length) console.log('PAGE ERRORS:\n' + [...new Set(errors)].slice(0, 15).join('\n'));
} finally {
  await browser.close();
}
