// Data source switch.
//   DATA_SOURCE = 'auto'    → use ../data/{ground,first,second,terrace}.json if ALL four exist, else the fixture
//   DATA_SOURCE = 'real'    → always the real JSON (missing floors are skipped)
//   DATA_SOURCE = 'fixture' → always the fixture
// The URL parameter ?data=fixture|real overrides it at runtime (handy for debugging the deployed site).
import type { ChecksFile, FloorData } from './types';
import { fixtureFloors } from './fixtures';
import { interior } from './interior';

export const DATA_SOURCE: 'auto' | 'real' | 'fixture' = 'auto';

const FLOOR_IDS = ['ground', 'first', 'second', 'terrace'] as const;

// Bundled at build time. Using a glob means the build still succeeds when files are absent.
const files = import.meta.glob(
  ['../../data/ground.json', '../../data/first.json', '../../data/second.json', '../../data/terrace.json', '../../data/checks.json'],
  { eager: true, import: 'default' },
) as Record<string, unknown>;

function file(name: string): unknown {
  return files[`../../data/${name}.json`];
}

function pickSource(): 'real' | 'fixture' {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('data') : null;
  if (q === 'fixture' || q === 'real') return q;
  if (DATA_SOURCE !== 'auto') return DATA_SOURCE;
  return FLOOR_IDS.every((id) => file(id)) ? 'real' : 'fixture';
}

export const source = pickSource();

export const floors: FloorData[] = (
  source === 'fixture'
    ? fixtureFloors
    : (FLOOR_IDS.map((id) => file(id)).filter(Boolean) as FloorData[])
)
  .map((f) => (source !== 'fixture' && interior[f.id] ? { ...f, furniture: interior[f.id] } : f))
  .sort((a, b) => a.elevation - b.elevation);

export const checks: ChecksFile | null = (file('checks') as ChecksFile | undefined) ?? null;
