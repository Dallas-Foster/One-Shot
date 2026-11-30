// T13: the screen flow state machine (docs/spec-client.md, Screens and flow).
import { describe, expect, it } from 'vitest';
import { DEV_STARTS } from '../src/app/app';
import { BOOT, ROOKIE_RUN, transition, type Action, type Screen } from '../src/app/state';
import type { RunResult } from '../src/game/result';

const result = (mode: 'rookie' | 'dry', entry = 1): RunResult => ({
  mode,
  buildingId: mode === 'rookie' ? 'rookie' : 'building-001',
  buildingName: 'Test',
  entry,
  escaped: true,
  clean: true,
  score: 120,
  carried: 100,
  bags: 1,
  ticks: 900,
  phases: { infiltrate: 300, crack: 100, loot: 50, getaway: 450 },
  leftInVault: 0,
  vaultOpened: true,
});

/** Apply actions in order from a screen. */
const play = (from: Screen, ...actions: Action[]): Screen => actions.reduce(transition, from);

describe('screen flow', () => {
  it('sends a first visit straight to the rookie job, and a return visit to the title', () => {
    expect(transition(BOOT, { type: 'booted', firstVisit: true })).toEqual(ROOKIE_RUN);
    expect(transition(BOOT, { type: 'booted', firstVisit: false })).toEqual({ name: 'title' });
  });

  it('goes rookie job → practice results → week on a first visit', () => {
    const r = result('rookie', 0);
    const s = play(BOOT, { type: 'booted', firstVisit: true }, { type: 'runEnded', result: r });
    expect(s).toEqual({ name: 'results', result: r });
    expect(transition(s, { type: 'continue' })).toEqual({ name: 'week' });
    expect(transition(s, { type: 'retry' })).toEqual(ROOKIE_RUN);
  });

  it('reaches a dry run from the title in three actions: play, dry run, pick an entry', () => {
    const s = play(
      BOOT,
      { type: 'booted', firstVisit: false },
      { type: 'play' },
      { type: 'dryRun' },
      { type: 'pickEntry', entry: 1 },
    );
    expect(s).toEqual({ name: 'run', mode: 'dry', entry: 1 });
  });

  it('runs dry results → debrief → week, and retries with the same entry', () => {
    const r = result('dry', 1);
    const res = transition({ name: 'run', mode: 'dry', entry: 1 }, { type: 'runEnded', result: r });
    expect(transition(res, { type: 'retry' })).toEqual({ name: 'run', mode: 'dry', entry: 1 });
    const debrief = transition(res, { type: 'debrief' });
    expect(debrief).toEqual({ name: 'debrief', result: r });
    expect(transition(debrief, { type: 'back' })).toEqual(res);
    expect(transition(debrief, { type: 'continue' })).toEqual({ name: 'week' });
  });

  it('has no debrief after the rookie job', () => {
    const res: Screen = { name: 'results', result: result('rookie') };
    expect(transition(res, { type: 'debrief' })).toBe(res);
  });

  it('quits a run from the pause menu to the week screen', () => {
    expect(transition(ROOKIE_RUN, { type: 'quitRun' })).toEqual({ name: 'week' });
    expect(transition({ name: 'run', mode: 'dry', entry: 0 }, { type: 'quitRun' })).toEqual({
      name: 'week',
    });
  });

  it('opens settings from the title or week and returns to where it came from', () => {
    const fromTitle = transition({ name: 'title' }, { type: 'settings' });
    expect(transition(fromTitle, { type: 'back' })).toEqual({ name: 'title' });
    const fromWeek = transition({ name: 'week' }, { type: 'settings' });
    expect(transition(fromWeek, { type: 'back' })).toEqual({ name: 'week' });
  });

  it('backs out entry → week → title, and the rookie job can be replayed', () => {
    expect(play({ name: 'entry' }, { type: 'back' }, { type: 'back' })).toEqual({ name: 'title' });
    expect(transition({ name: 'week' }, { type: 'rookie' })).toEqual(ROOKIE_RUN);
    expect(transition({ name: 'title' }, { type: 'rookie' })).toEqual(ROOKIE_RUN);
  });

  it('ignores actions that do not apply, returning the same screen object', () => {
    const run: Screen = { name: 'run', mode: 'dry', entry: 0 };
    expect(transition(run, { type: 'back' })).toBe(run); // Esc pauses instead
    expect(transition(run, { type: 'play' })).toBe(run);
    const title: Screen = { name: 'title' };
    expect(transition(title, { type: 'back' })).toBe(title);
    expect(transition(title, { type: 'pickEntry', entry: 0 })).toBe(title);
    expect(transition(BOOT, { type: 'play' })).toBe(BOOT);
  });

  it('reaches each dev ?screen= start from a returning boot', () => {
    for (const [name, actions] of Object.entries(DEV_STARTS)) {
      const s = play(BOOT, { type: 'booted', firstVisit: false }, ...actions);
      expect(s.name).toBe(name);
    }
  });
});
