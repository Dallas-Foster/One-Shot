// One of every screen, for the ad placement tests.
import type { RankedRunInfo } from '@one-job/shared';
import type { RunMode } from '@one-job/sim';
import type { Screen } from '../src/app/state';
import type { RunResult } from '../src/game/result';

export function resultOf(mode: RunMode): RunResult {
  return {
    mode,
    buildingId: 'building-001',
    buildingName: 'Copperline Savings Bank',
    entry: 0,
    escaped: true,
    clean: false,
    score: 1_000,
    carried: 1_000,
    bags: 1,
    ticks: 3_000,
    phases: { infiltrate: 1_000, crack: 500, loot: 500, getaway: 1_000 },
    leftInVault: 0,
    vaultOpened: true,
  };
}

const INFO: RankedRunInfo = {
  runId: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f',
  weekId: 3,
  entry: 0,
  seed: 1,
  unlockedFloors: 3,
  buildingId: 'building-001',
  buildingVersion: 1,
};
const SHOT = { info: INFO, stored: null };

export const S = {
  title: { name: 'title' },
  week: { name: 'week' },
  entry: { name: 'entry' },
  dryRun: { name: 'run', mode: 'dry', entry: 0 },
  rookieRun: { name: 'run', mode: 'rookie', entry: 0 },
  dryResults: { name: 'results', result: resultOf('dry') },
  rookieResults: { name: 'results', result: resultOf('rookie') },
  dryDebrief: { name: 'debrief', result: resultOf('dry') },
  settings: { name: 'settings', back: { name: 'week' } },
  shop: { name: 'shop', back: { name: 'week' }, checkout: null },
  signIn: { name: 'signIn', back: { name: 'week' }, then: 'walkIn' },
  walkIn: { name: 'walkIn' },
  resume: { name: 'resume', shot: SHOT },
  ranked: { name: 'ranked', shot: SHOT },
  rankedResults: { name: 'rankedResults', result: resultOf('ranked'), info: INFO },
  rankedDebrief: { name: 'rankedDebrief', weekId: 3, back: { name: 'week' } },
} satisfies Record<string, Screen>;
