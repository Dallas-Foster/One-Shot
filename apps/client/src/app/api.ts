// Typed HTTP client for the server (docs/spec-server.md "API endpoints"). Every request and
// response shape comes from packages/shared/src/schemas.ts, and every response is parsed with its
// zod schema before the game trusts it. Failures throw ApiError: `network` when the server could
// not be reached (offline, timeout, CORS), otherwise the server's error code.
import {
  ActiveRunResponse,
  AddFriendResponse,
  BoardResponse,
  BuildingResponse,
  CatalogResponse,
  CheckoutResponse,
  ChunkResponse,
  DryRunResponse,
  ErrorResponse,
  FinishResponse,
  FriendsResponse,
  MeResponse,
  OkResponse,
  RankedStartResponse,
  ResultsResponse,
  RewardClaimResponse,
  SessionResponse,
  WeekCurrentResponse,
  type ApiErrorCode,
  type BoardQuery,
  type ChunkRequest,
  type CrazyGamesAuthRequest,
  type BuyRequest,
  type DryRunRequest,
  type EquipRequest,
  type FinishRequest,
  type RewardClaimRequest,
} from '@one-job/shared';

/** What call() needs from a zod schema (the client reaches zod only through shared). */
type Schema<T> = { safeParse(data: unknown): { success: true; data: T } | { success: false } };

export type ApiFailure = ApiErrorCode | 'network' | 'bad_response';

export class ApiError extends Error {
  readonly status: number; // 0 when no response arrived
  readonly code: ApiFailure;

  constructor(status: number, code: ApiFailure, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  /** Worth trying again later: no response, a server failure or a rate limit. */
  get retryable(): boolean {
    return this.status === 0 || this.status >= 500 || this.status === 429;
  }
}

export function asApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  return new ApiError(0, 'network', err instanceof Error ? err.message : String(err));
}

export type ApiOptions = {
  baseUrl: string;
  /** The session token to send as the bearer, if any. */
  token: () => string | null;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

export const API_TIMEOUT_MS = 10_000;

export type Api = ReturnType<typeof createApi>;

export function createApi(o: ApiOptions) {
  const doFetch = o.fetch ?? globalThis.fetch.bind(globalThis);
  const base = o.baseUrl.replace(/\/+$/, '');

  async function call<T>(
    schema: Schema<T>,
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    token: string | null = o.token(),
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (token !== null) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(o.timeoutMs ?? API_TIMEOUT_MS),
      });
    } catch (err) {
      throw asApiError(err);
    }
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // Empty or non-JSON body: handled below.
    }
    if (!res.ok) {
      const e = ErrorResponse.safeParse(data);
      if (e.success) throw new ApiError(res.status, e.data.error, e.data.message);
      throw new ApiError(res.status, res.status >= 500 ? 'internal' : 'bad_response');
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) throw new ApiError(res.status, 'bad_response', `${method} ${path}`);
    return parsed.data;
  }

  const q = (params: Record<string, string | undefined>): string => {
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) s.set(k, v);
    const text = s.toString();
    return text === '' ? '' : `?${text}`;
  };

  return {
    guest: () => call(SessionResponse, 'POST', '/auth/guest', {}, null),
    magicStart: (email: string) => call(OkResponse, 'POST', '/auth/magic/start', { email }),
    /** Send the guest session (the default token) so its practice data merges. */
    magicVerify: (token: string) => call(SessionResponse, 'POST', '/auth/magic/verify', { token }),
    /** A CrazyGames user token (SDK getUserToken); the guest session is sent so it merges. */
    crazyGames: (token: string) =>
      call(SessionResponse, 'POST', '/auth/crazygames', { token } satisfies CrazyGamesAuthRequest),
    me: (token?: string) => call(MeResponse, 'GET', '/me', undefined, token ?? o.token()),
    weekCurrent: () => call(WeekCurrentResponse, 'GET', '/week/current'),
    building: (weekId: number) => call(BuildingResponse, 'GET', `/building/${weekId}`),
    dryRun: (body: DryRunRequest) => call(DryRunResponse, 'POST', '/runs/dry', body),
    rankedStart: (entry: number) =>
      call(RankedStartResponse, 'POST', '/runs/ranked/start', { entry }),
    chunk: (runId: string, body: ChunkRequest) =>
      call(ChunkResponse, 'POST', `/runs/ranked/${runId}/chunk`, body),
    active: () => call(ActiveRunResponse, 'GET', '/runs/ranked/active'),
    finish: (runId: string, body: FinishRequest) =>
      call(FinishResponse, 'POST', `/runs/ranked/${runId}/finish`, body),
    board: (weekId: number, query: Partial<BoardQuery>) =>
      call(BoardResponse, 'GET', `/boards/${weekId}${q(query)}`),
    results: (weekId: number) => call(ResultsResponse, 'GET', `/results/${weekId}/me`),
    friends: () => call(FriendsResponse, 'GET', '/friends'),
    addFriend: (code: string) => call(AddFriendResponse, 'POST', '/friends', { code }),
    catalog: () => call(CatalogResponse, 'GET', '/shop/catalog'),
    /** Spend Loot; answers with the updated profile. */
    buyWithLoot: (itemId: string) =>
      call(MeResponse, 'POST', '/shop/buy-with-loot', { itemId } satisfies BuyRequest),
    /** A Stripe Checkout page for the item (site build). */
    checkout: (itemId: string) =>
      call(CheckoutResponse, 'POST', '/shop/checkout', { itemId } satisfies BuyRequest),
    /** After a completed rewarded ad: +100 Loot, 3 a day. */
    claimReward: () =>
      call(RewardClaimResponse, 'POST', '/rewards/claim', {
        placement: 'loot',
      } satisfies RewardClaimRequest),
    /** Put on an owned mask (null = the default); answers with the updated profile. */
    equip: (itemId: string | null) =>
      call(MeResponse, 'POST', '/me/equip', { slot: 'mask', itemId } satisfies EquipRequest),
    /** Choose the name shown on the boards (signed-in, once a day); answers with the profile. */
    setName: (name: string) => call(MeResponse, 'POST', '/me/name', { name }),
  };
}

/** Only the ranked endpoints: what the ranked runner and offline finish need. */
export type RankedApi = Pick<Api, 'chunk' | 'active' | 'finish'>;
