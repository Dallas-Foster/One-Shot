// pnpm replay-check <runId> [<runId> …]
// pnpm replay-check --rejected [--week N]
// Re-runs the server's validation check for stored ranked runs and prints the claim next to the
// replay, for the manual review a rejection asks for (docs/spec-server.md "Jobs: Validation").
// Read-only: it never changes a run. Reads DATABASE_URL from apps/server/.env.
import { pathToFileURL } from 'node:url';
import { connectDb } from '../apps/server/src/db/client';
import type { Verdict } from '../apps/server/src/runs/judge';
import { reviewRuns, type CheckedRun } from '../apps/server/src/runs/review';
import { createBuildingCache } from '../apps/server/src/weeks/building-cache';

export type { CheckedRun };

export interface CheckArgs {
  ids: string[];
  rejected: boolean;
  week: number | undefined;
}

const USAGE = 'usage: replay-check <runId> [<runId> …] | --rejected [--week N]';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseArgs(args: readonly string[]): CheckArgs {
  const out: CheckArgs = { ids: [], rejected: false, week: undefined };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (a === '--rejected') out.rejected = true;
    else if (a === '--week') {
      const n = Number(args[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error(`--week needs a week number\n${USAGE}`);
      out.week = n;
    } else if (UUID.test(a)) out.ids.push(a.toLowerCase());
    else throw new Error(`not a run id: ${a}\n${USAGE}`);
  }
  if (out.ids.length === 0 && !out.rejected) throw new Error(USAGE);
  if (out.week !== undefined && !out.rejected)
    throw new Error(`--week goes with --rejected\n${USAGE}`);
  return out;
}

/** A plain-text report for one run: its claim, the replay and the verdict. */
export function formatCheck(run: CheckedRun, verdict: Verdict): string {
  const lines = [
    `run ${run.id}  week ${run.weekId}  ${run.building}  seed ${run.seed}  entry ${run.entry}` +
      `  status ${run.status}  inputs ${run.lastTick} ticks`,
  ];
  const c = run.claim;
  lines.push(
    c === null
      ? '  claimed   (not finished)'
      : `  claimed   score ${c.score}  ticks ${c.ticks}  hash ${c.hash}`,
  );
  const r = verdict.result;
  lines.push(
    r === null
      ? '  replayed  (failed)'
      : `  replayed  score ${r.score}  ticks ${r.ticks}  hash ${r.finalHash}` +
          `  clean ${r.clean ? 'yes' : 'no'}  caught ${r.caught ? 'yes' : 'no'}`,
  );
  lines.push(verdict.ok ? '  verdict   MATCH' : `  verdict   MISMATCH: ${verdict.reason}`);
  return lines.join('\n');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const url = process.env['DATABASE_URL'];
  if (url === undefined) throw new Error('DATABASE_URL is not set (copy apps/server/.env.example)');
  const { db, close } = connectDb(url, { max: 1 });
  try {
    const query = args.rejected
      ? { rejected: true as const, ...(args.week === undefined ? {} : { week: args.week }) }
      : { ids: args.ids };
    const review = await reviewRuns(db, createBuildingCache(db), query);
    for (const id of review.missing) console.log(`run ${id}: not found`);
    for (const { run, verdict } of review.checked)
      console.log(`${formatCheck(run, verdict)}
`);
    const mismatches = review.checked.filter((c) => !c.verdict.ok).length;
    console.log(`${review.checked.length} run(s) checked, ${mismatches} mismatch(es)`);
    if (review.missing.length > 0) process.exitCode = 1;
  } finally {
    await close();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
