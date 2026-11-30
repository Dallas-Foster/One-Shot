// Share card (docs/spec-client.md, Share card): text only, copied to the clipboard, pastes
// anywhere.
//
//   ONE JOB #12 · $4.18M · Clean getaway
//   🟩🟩🟨🟥  #312 of 18,402
//   one-job.gg/12
//
// One square per phase (infiltrate, crack, loot, getaway): green = faster than the week's median,
// yellow = within 20%, red = slower, or the phase where money was lost.
import { PHASES, type PhaseMedians, type PhaseName, type PhaseTicks } from '@one-job/shared';
import { formatMoney } from './format';

/** Placeholder until the name is cleared. */
export const SHARE_DOMAIN = 'one-job.gg';

export type Square = 'green' | 'yellow' | 'red';
export const SQUARE_EMOJI: Record<Square, string> = { green: '🟩', yellow: '🟨', red: '🟥' };

export type ShareInput = {
  week: number;
  score: number; // thousands of dollars
  escaped: boolean;
  clean: boolean;
  phases: PhaseTicks;
  medians: PhaseMedians;
  leftInVault: number; // thousands of dollars
  rank: number;
  of: number; // crews this week
};

/** Where money was lost: the vault stayed shut, money stayed in it, or the crew was caught. */
function moneyLost(p: PhaseName, i: ShareInput): boolean {
  if (p === 'loot') return i.leftInVault > 0;
  if (p === 'getaway') return !i.escaped;
  return false; // infiltrate and crack lose money only by never finishing (null ticks)
}

export function phaseSquare(you: number | null, median: number | null, lost: boolean): Square {
  if (lost || you === null) return 'red';
  if (median === null || you < median) return 'green'; // nobody to compare with yet: you set it
  if (you * 5 <= median * 6) return 'yellow'; // within 20% of the median
  return 'red';
}

export function phaseSquares(i: ShareInput): Square[] {
  return PHASES.map((p) => phaseSquare(i.phases[p], i.medians[p], moneyLost(p, i)));
}

export function outcomeLabel(i: Pick<ShareInput, 'escaped' | 'clean' | 'score'>): string {
  if (!i.escaped) return 'Caught';
  return i.clean && i.score > 0 ? 'Clean getaway' : 'Escaped';
}

export function shareCard(i: ShareInput): string {
  const squares = phaseSquares(i)
    .map((s) => SQUARE_EMOJI[s])
    .join('');
  const of = Math.max(i.of, i.rank).toLocaleString('en-US');
  return [
    `ONE JOB #${i.week} · ${formatMoney(i.score)} · ${outcomeLabel(i)}`,
    `${squares}  #${i.rank.toLocaleString('en-US')} of ${of}`,
    `${SHARE_DOMAIN}/${i.week}`,
  ].join('\n');
}

export type ClipboardEnv = {
  clipboard?: { writeText(text: string): Promise<void> } | undefined;
  document?: Document | undefined;
};

/** Copy text; falls back to a hidden textarea where the async clipboard is unavailable. */
export async function copyText(
  text: string,
  env: ClipboardEnv = {
    clipboard: globalThis.navigator?.clipboard,
    document: globalThis.document,
  },
): Promise<boolean> {
  try {
    if (env.clipboard !== undefined) {
      await env.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission refused or not focused: try the fallback.
  }
  const doc = env.document;
  if (doc === undefined) return false;
  const area = doc.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  doc.body.append(area);
  area.select();
  let ok: boolean;
  try {
    ok = doc.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}
