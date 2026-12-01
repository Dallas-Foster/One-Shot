// This week as the title, week, entry and walk-in screens see it: GET /week/current, the served
// building from GET /building/:weekId, the global and friends boards, and the player's shot
// (GET /results/:weekId/me). When the server is out of reach the game still plays: dry runs use
// the bundled building on the local calendar and nothing is submitted.
import type {
  BoardResponse,
  BuildingResponse,
  ResultsResponse,
  WeekCurrentResponse,
} from '@one-job/shared';
import type { Building } from '@one-job/sim';
import { DEFAULT_BUILDING, launchWeek } from '../game/buildings';
import { asApiError, type Api } from './api';
import type { PendingFinish } from './pending';
import type { Session } from './session';

export type WeekInfo = {
  online: boolean;
  /** The ONE JOB week number ("ONE JOB #12"); null offline. */
  number: number | null;
  buildingId: string;
  /** Ranked shots taken this week; null offline. */
  crews: number | null;
  /** This week's best validated score, whole dollars. */
  topTake: number | null;
  /** Why the week is offline, for the screens. */
  note: string | null;
  /** Dev ?building= preview of another week's building: dry runs only, never submitted. */
  preview?: boolean;
};

/** What GET /building served: dry runs must replay against exactly this (POST /runs/dry). */
export type Served = Pick<BuildingResponse, 'weekId' | 'unlockedFloors' | 'getawayOpen'>;

export type WeekBundle = {
  week: WeekInfo;
  /** The building dry runs play: the served one online, the bundled one offline. */
  building: Building;
  served: Served | null;
  global: BoardResponse | null;
  friends: BoardResponse | null;
  /** The player's ranked shot this week (signed-in players who took one). */
  shot: ResultsResponse | null;
  /** Server clock minus device clock, ms. */
  skewMs: number;
};

export const OFFLINE_NOTE = 'Offline: practice only';
export const NO_WEEK_NOTE = 'No job is scheduled this week';

export function weekInfo(w: WeekCurrentResponse): WeekInfo {
  return {
    online: true,
    number: w.week,
    buildingId: w.buildingId,
    crews: w.crews,
    topTake: w.topTake,
    note: null,
  };
}

export function offlineWeek(note: string = OFFLINE_NOTE): WeekInfo {
  return {
    online: false,
    number: null,
    buildingId: DEFAULT_BUILDING,
    crews: null,
    topTake: null,
    note,
  };
}

export type WeekDeps = {
  api: Pick<Api, 'weekCurrent' | 'building' | 'board' | 'results'>;
  session: Pick<Session, 'ready' | 'isMember'>;
  /** The bundled building, for offline play. */
  localBuilding(id: string): Promise<Building>;
  clientNow(): number;
};

const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

export async function loadWeekBundle(d: WeekDeps): Promise<WeekBundle> {
  const offline = async (note: string): Promise<WeekBundle> => ({
    week: offlineWeek(note),
    building: await d.localBuilding(DEFAULT_BUILDING),
    served: null,
    global: null,
    friends: null,
    shot: null,
    skewMs: 0,
  });

  if ((await d.session.ready()) === null) return offline(OFFLINE_NOTE);
  let w: WeekCurrentResponse;
  let res: BuildingResponse;
  try {
    w = await d.api.weekCurrent();
    res = await d.api.building(w.week);
  } catch (err) {
    return offline(asApiError(err).code === 'not_found' ? NO_WEEK_NOTE : OFFLINE_NOTE);
  }
  const skewMs = Date.parse(w.serverTime) - d.clientNow();
  const [global, friends, shot] = await Promise.all([
    orNull(d.api.board(w.week, { scope: 'global' })),
    orNull(d.api.board(w.week, { scope: 'friends' })),
    d.session.isMember() ? orNull(d.api.results(w.week)) : Promise.resolve(null),
  ]);
  const building: Building = res.building;
  return {
    week: weekInfo(w),
    building,
    served: {
      weekId: res.weekId,
      unlockedFloors: res.unlockedFloors,
      getawayOpen: res.getawayOpen,
    },
    global,
    friends,
    shot,
    skewMs,
  };
}

/**
 * A shot the server still sees as started but whose finish is saved on this device (it has not
 * been delivered yet) shows as finished: it must never be offered for resume.
 */
export function withPending(
  shot: ResultsResponse | null,
  p: PendingFinish | null,
): ResultsResponse | null {
  if (shot === null || p === null || shot.runId !== p.runId || shot.status !== 'started') {
    return shot;
  }
  return { ...shot, status: 'finished', claimedScore: p.claim.score, claimedTicks: p.claim.ticks };
}

/** Practice best to show: the better of this device's and the server's. */
export function bestOf(local: number | null, friends: BoardResponse | null): number | null {
  const server = friends?.me?.score ?? null;
  if (local === null) return server;
  return server === null ? local : Math.max(local, server);
}

/**
 * Dev aid (?building=): the week with a bundled building swapped in, so any building can be
 * practised before its week. Nothing was served for it, so its dry runs are never submitted.
 */
export async function withDevBuilding(
  wb: WeekBundle,
  id: string | null,
  localBuilding: (id: string) => Promise<Building>,
): Promise<WeekBundle> {
  if (id === null || id === wb.building.id) return wb;
  const building = await localBuilding(id);
  // Label it with the week this building opens in at launch, not the live week.
  const week = { ...wb.week, number: launchWeek(id), buildingId: id, preview: true };
  return { ...wb, week, building, served: null };
}
