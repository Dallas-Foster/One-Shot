// CrazyGames user tokens (SDK `user.getUserToken()`): RS256 JWTs. The public key is served as
// `{ "publicKey": "<PEM>" }` at CRAZYGAMES_PUBLIC_KEY_URL. CrazyGames' docs say to check the
// token's gameId too, or a token issued for another game could sign in here.
import { z } from 'zod';
import { verifyRs256 } from './jwt';

const KeyDocument = z.object({ publicKey: z.string().min(1) });

const UserTokenClaims = z
  .object({
    userId: z.string().min(1),
    gameId: z.union([z.string(), z.number()]),
    username: z.string().optional(),
  })
  .loose();

export interface CrazyGamesUser {
  userId: string;
  username: string;
}

export interface CrazyGamesVerifier {
  /** The user behind a valid token for this game, or null. Throws if the key cannot be fetched. */
  verify(token: string): Promise<CrazyGamesUser | null>;
}

export class KeyFetchError extends Error {}

export interface CrazyGamesOptions {
  keyUrl: string;
  gameId: string | undefined;
  fetch: typeof fetch;
  now: () => number;
  /** Minimum gap between key re-fetches triggered by failed verifications. */
  refetchCooldownMs?: number;
}

export function createCrazyGamesVerifier(options: CrazyGamesOptions): CrazyGamesVerifier {
  const cooldown = options.refetchCooldownMs ?? 60_000;
  let cached: { pem: string; fetchedAt: number } | null = null;

  async function fetchKey(): Promise<string> {
    let doc: unknown;
    try {
      const res = await options.fetch(options.keyUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      doc = await res.json();
    } catch (err) {
      throw new KeyFetchError(`CrazyGames public key fetch failed: ${String(err)}`);
    }
    const parsed = KeyDocument.safeParse(doc);
    if (!parsed.success) throw new KeyFetchError('CrazyGames public key document has no publicKey');
    cached = { pem: parsed.data.publicKey, fetchedAt: options.now() };
    return cached.pem;
  }

  return {
    async verify(token) {
      if (options.gameId === undefined) return null;
      const nowSec = Math.floor(options.now() / 1000);
      const wasCached = cached !== null;
      let payload = verifyRs256(token, cached?.pem ?? (await fetchKey()), nowSec);
      // The key may have rotated: re-fetch once, at most every `cooldown` ms.
      if (payload === null && wasCached && cached !== null) {
        if (options.now() - cached.fetchedAt >= cooldown) {
          payload = verifyRs256(token, await fetchKey(), nowSec);
        }
      }
      const claims = UserTokenClaims.safeParse(payload);
      if (!claims.success || String(claims.data.gameId) !== options.gameId) return null;
      return { userId: claims.data.userId, username: (claims.data.username ?? '').trim() };
    },
  };
}
