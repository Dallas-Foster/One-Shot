// GET /week/current and GET /building/:weekId (docs/spec-server.md "API endpoints").
// Unlocks are computed from the clock, so they flip exactly at midnight UTC even if the
// rotation job has not run yet.
import type { FastifyInstance } from 'fastify';
import {
  GETAWAY_DAY,
  WeekIdParams,
  dayOpensAt,
  floorOpensAt,
  getawayOpen,
  rankedWindowOpen,
  unlockedFloorCount,
  weekTimes,
  type BuildingResponse,
  type WeekCurrentResponse,
} from '@one-job/shared';
import type { Building } from '@one-job/sim';
import { requireUser } from '../auth/session';
import type { AppContext } from '../context';
import { HttpError, parseBody } from '../http';
import { serveBuilding } from '../weeks/served-building';
import { findCurrentWeek, findWeek, loadBuilding, weekStats, type WeekRow } from '../weeks/store';

const iso = (ms: number) => new Date(ms).toISOString();

export function weekRoutes(app: FastifyInstance, ctx: AppContext): void {
  // Building versions are immutable, so each is parsed once per process.
  const cache = new Map<string, Promise<Building>>();
  const building = (w: WeekRow): Promise<Building> => {
    const key = `${w.buildingId}@${w.buildingVersion}`;
    let hit = cache.get(key);
    if (hit === undefined) {
      hit = loadBuilding(ctx.db, w.buildingId, w.buildingVersion);
      hit.catch(() => cache.delete(key));
      cache.set(key, hit);
    }
    return hit;
  };

  app.get('/week/current', async (req): Promise<WeekCurrentResponse> => {
    await requireUser(ctx, req);
    const now = ctx.now();
    const week = await findCurrentWeek(ctx.db, now);
    if (week === undefined) throw new HttpError(404, 'not_found', 'no week is scheduled');
    const [b, stats] = await Promise.all([building(week), weekStats(ctx.db, week.id)]);
    const t = weekTimes(week.startsAt.getTime());
    return {
      week: week.id,
      buildingId: week.buildingId,
      buildingVersion: week.buildingVersion,
      buildingName: b.name,
      status: week.status,
      startsAt: iso(t.startsAt),
      rankedOpensAt: iso(t.rankedOpensAt),
      rankedClosesAt: iso(t.rankedClosesAt),
      endsAt: iso(t.endsAt),
      floorOpensAt: floorOpensAt(b.unlockDay, t.startsAt).map(iso),
      unlockedFloors: unlockedFloorCount(b.unlockDay, t.startsAt, now),
      getawayOpensAt: iso(dayOpensAt(t.startsAt, GETAWAY_DAY)),
      getawayOpen: getawayOpen(t.startsAt, now),
      rankedOpen: rankedWindowOpen(t.startsAt, now),
      serverTime: iso(now),
      ...stats,
    };
  });

  app.get('/building/:weekId', async (req): Promise<BuildingResponse> => {
    await requireUser(ctx, req);
    const { weekId } = parseBody(WeekIdParams, req.params);
    const now = ctx.now();
    const week = await findWeek(ctx.db, weekId);
    // A week that has not started looks the same as one that does not exist.
    if (week === undefined || week.startsAt.getTime() > now) {
      throw new HttpError(404, 'not_found', 'no such week');
    }
    const b = await building(week);
    const startsAt = week.startsAt.getTime();
    const unlockedFloors = unlockedFloorCount(b.unlockDay, startsAt, now);
    if (unlockedFloors === 0) throw new HttpError(404, 'not_found', 'no floor is open yet');
    const getaway = getawayOpen(startsAt, now);
    return {
      weekId,
      unlockedFloors,
      getawayOpen: getaway,
      building: serveBuilding(b, { unlockedFloors, getawayOpen: getaway }),
    };
  });
}
