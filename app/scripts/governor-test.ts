// npx tsx scripts/governor-test.ts — Auto-quality decision rule against synthetic frame-rate traces.
import { governorStep, type GovState } from '../src/gfx/governor';
import type { Tier } from '../src/gfx/store';

function run(start: Tier, failed: Tier[], trace: number[]) {
  const a: GovState = { failed: new Set(failed), good: 0, bad: 0 };
  let tier = start; const path: string[] = [start];
  for (const fps of trace) { const n = governorStep(a, tier, fps); if (n) { tier = n; path.push(n); } }
  return path.join('>');
}
const rep = (v: number, n: number) => Array(n).fill(v);
const cases: [string, string, string][] = [
  ['Medium holds at a steady 45 fps', run('medium', ['high'], rep(45, 40)), 'medium'],
  ['Medium holds at 39 fps', run('medium', ['high'], rep(39, 40)), 'medium'],
  ['Medium rides out two slow windows', run('medium', ['high'], [45, 30, 30, 45, 30, 30, 45]), 'medium'],
  ['Medium yields after three windows under 38', run('medium', ['high'], [45, 36, 36, 36, 60]), 'medium>low'],
  ['Medium yields at once under 20', run('medium', ['high'], [45, 15, 60]), 'medium>low'],
  ['Low never climbs back to a failed Medium', run('medium', ['high'], [...rep(30, 3), ...rep(60, 30)]), 'medium>low'],
  ['Medium never climbs to High on a weak GPU', run('medium', ['high'], rep(60, 30)), 'medium'],
  ['High yields to Medium after two windows under 50', run('high', [], [60, 46, 46, 46, 46, 46]), 'high>medium'],
  ['High at 46 fps stops at Medium, not Low', run('high', [], rep(46, 40)), 'high>medium'],
  ['Strong GPU climbs Medium to High after six good windows', run('medium', [], rep(60, 6)), 'medium>high'],
  ['Low stays Low however slow', run('low', ['medium', 'high'], rep(5, 20)), 'low'],
];
let fail = 0;
for (const [name, got, want] of cases) { const ok = got === want; if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (got ${got}, want ${want})`}`); }
console.log(fail ? `RESULT: FAIL — ${fail} of ${cases.length}` : `RESULT: PASS — all ${cases.length} cases`);
process.exit(fail ? 1 : 0);
