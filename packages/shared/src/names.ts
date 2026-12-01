// Player names (POST /me/name): the rules the profile screen and the server share. A name is
// 3–16 characters of letters, digits, spaces and _ - . with no leading, trailing or doubled
// spaces. Names that impersonate the game or staff, copy the generated defaults ("Thief 1234"),
// or contain a blocked word are refused. Unique per player, ignoring case (enforced by the server).
import { z } from 'zod';

export const NAME_MIN = 3;
export const NAME_MAX = 16;
/** A player may change their name once per this many hours. */
export const NAME_COOLDOWN_HOURS = 24;

const ALLOWED = /^[\p{L}\p{N}_.-]+(?: [\p{L}\p{N}_.-]+)*$/u;
const GENERATED = /^(guest|crew|thief) ?\d{1,6}$/i;

/** Impersonation: the game, its staff and its providers. Checked against the squashed name. */
const RESERVED = [
  'admin',
  'administrator',
  'moderator',
  'staff',
  'support',
  'official',
  'onejob',
  'boreas',
  'system',
  'stripe',
  'crazygames',
];

/** Blocked words, matched inside the squashed name (a short list; reports handle the rest). */
const BLOCKED = [
  'fuck',
  'shit',
  'cunt',
  'bitch',
  'whore',
  'slut',
  'nigg',
  'fagg',
  'retard',
  'rape',
  'nazi',
  'hitler',
  'porn',
  'pedo',
  'kkk',
];

/** Tidy what the player typed: trim and collapse runs of spaces. */
export function tidyName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Lower-case, undo common look-alikes and drop separators, for the word checks. */
export function squashName(name: string): string {
  const map: Record<string, string> = {
    '0': 'o',
    '1': 'i',
    '3': 'e',
    '4': 'a',
    '5': 's',
    '7': 't',
    '8': 'b',
  };
  return name
    .toLowerCase()
    .replace(/[0134578]/g, (c) => map[c] ?? c)
    .replace(/[\s_.-]+/g, '');
}

/** Why a (tidied) name can't be used, in words a player understands; null if it's fine. */
export function nameProblem(name: string): string | null {
  if (name.length < NAME_MIN) return `Use at least ${NAME_MIN} characters.`;
  if (name.length > NAME_MAX) return `Use at most ${NAME_MAX} characters.`;
  if (!ALLOWED.test(name)) return 'Use letters, numbers, spaces, _ - or . only.';
  if (/^\d+$/.test(name.replace(/[ _.-]/g, ''))) return 'Use at least one letter.';
  if (GENERATED.test(name)) return 'Pick something of your own.';
  const squashed = squashName(name);
  if (RESERVED.some((w) => squashed === w || squashed.startsWith(w) || squashed.endsWith(w))) {
    return 'That name is reserved.';
  }
  if (BLOCKED.some((w) => squashed.includes(w))) return 'Pick a different name.';
  return null;
}

/** POST /me/name. The name is tidied, then checked with nameProblem. */
export const SetNameRequest = z.object({
  name: z
    .string()
    .max(64)
    .transform(tidyName)
    .superRefine((name, ctx) => {
      const problem = nameProblem(name);
      if (problem !== null) ctx.addIssue({ code: 'custom', message: problem });
    }),
});
export type SetNameRequest = z.infer<typeof SetNameRequest>;
