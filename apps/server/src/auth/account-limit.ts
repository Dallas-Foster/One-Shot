// "At most 3 new accounts per IP per day" (docs/spec-server.md "Anti-cheat" 4), applied to
// signed-in accounts (email, CrazyGames). Guests have their own per-IP rate limit instead.
// In memory: resets on restart and is per process, which is fine for the single MVP server.

export const NEW_ACCOUNTS_PER_IP_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const PRUNE_ABOVE = 10_000;

export interface AccountLimiter {
  canCreate(ip: string, nowMs: number): boolean;
  record(ip: string, nowMs: number): void;
}

export function createAccountLimiter(maxPerDay = NEW_ACCOUNTS_PER_IP_PER_DAY): AccountLimiter {
  const counts = new Map<string, { day: number; count: number }>();
  const today = (nowMs: number) => Math.floor(nowMs / DAY_MS);
  const countFor = (ip: string, day: number) => {
    const entry = counts.get(ip);
    return entry !== undefined && entry.day === day ? entry.count : 0;
  };
  return {
    canCreate(ip, nowMs) {
      return countFor(ip, today(nowMs)) < maxPerDay;
    },
    record(ip, nowMs) {
      const day = today(nowMs);
      if (counts.size > PRUNE_ABOVE) {
        for (const [key, entry] of counts) if (entry.day !== day) counts.delete(key);
      }
      counts.set(ip, { day, count: countFor(ip, day) + 1 });
    },
  };
}
