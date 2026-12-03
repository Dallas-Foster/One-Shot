# Money spec: ads + cosmetics

> Source: ONE JOB — MVP build plan, section 2 and 10 (2026-11-28). Keep this file in sync with the plan.

## Monetization decision: ads + cosmetics

**Both, with cosmetics as the margin and ads as the volume.** Run cosmetics alone and you give up the portal audience, because portals only take ad-integrated games. Run ads alone and you give up about 85% of what each active player is worth. At Base-case volumes, both together earn about $1,950–$2,580 a month against $1,412 for cosmetics alone, and reach about 3× as many players.

**Per-player value.**

| Stream | Formula | Value per 1,000 daily players per month | Label |
| --- | --- | --- | --- |
| Ads (CrazyGames build) | (2.5 midgame × $3 eCPM + 0.5 rewarded × $5 eCPM) ÷ 1,000 = $0.010 per daily player, × 60% developer share = $0.006 | **~$180** | eCPMs [ASSUMPTION], anchored on web rewarded at ~$4–15 in the US and ~$1–3 in tier-3 countries ([AppLixir](https://www.applixir.com/?p=4354), [Playgama](https://playgama.com/blog/2026/04/15/10-ways-to-monetize-html5-games-that-actually-work-in-2026/)); share from CrazyGames 2026 jam terms ([Cinevva](https://app.cinevva.com/guides/web-game-monetization)) |
| Cosmetics | 2% monthly payers × $9 × 89% after fees, at DAU/MAU 0.15 = $0.036 per daily player | **~$1,080** | Assessment, section 9 |

The ad number is capped by the format. CrazyGames allows at most one midgame ad every 3 minutes and never during play ([CrazyGames ad requirements](https://docs.crazygames.com/requirements/ads/)). With 3–5 minute dry runs and ~15 minutes of play a day, 2–3 midgames per daily player is the realistic ceiling.

**The three options at Base volumes.** Assumes 8,800 monthly players on your own site (assessment Base, Month 12) and 20,000 more on CrazyGames, about 3,000 daily [ASSUMPTION: modest for a portal with 35–60M monthly users].

| Option | Who you reach | Monthly net revenue | Trade-off |
| --- | --- | --- | --- |
| A. Cosmetics only (own site; portals refuse ad-free games) | ~8,800 | **$1,412** | Cleanest experience; smallest audience; the Base distribution problem stays |
| B. Ads only (CrazyGames) | ~20,000 | **$540** (3,000 × $0.006 × 30) | Earns from everyone but very little per player; ignores your best customers |
| C. **Both** (cosmetics on both builds, ads on CrazyGames) | ~28,800 | **$1,952 now; ~$2,580** once CrazyGames enables in-game purchases (20,000 × 0.5% × $9 × 70%) | More code (two builds, one backend); ads cost a little retention |

Option C also compounds: 3× the players means 3× the share cards and friend invites, and the boards look alive sooner.

**Rules that keep it fair (built into the code, not left to judgement).**

1. No ad ever interrupts a run, and no ad appears on the walk-in, ranked run or ranked results screens. The shot is sacred.
2. Midgame ads only after a **dry-run** results screen, through the SDK, which enforces the 3-minute cap.
3. Rewarded ads only for things that never touch the ranked score: **Scout Cam** (shows camera cones for one dry run) and **+100 Loot** soft currency (3 a day, server-capped).
4. Rewarded and midgame ads are never offered in the same scene, a CrazyGames rule ([ads guidelines](https://crazygames-prod.firebaseapp.com/general/ads-guidelines)).
5. Your own site has **no ads** at launch. Google's H5 Games Ads is in closed beta and needs approval ([Google](https://developers.google.cn/ad-placement/docs/beta?hl=th)); apply, and add it only if accepted.
6. Cosmetics are cosmetic: masks, outfits, getaway vehicles. No Tuning, no extra shots, no boxes with random contents.

**Shop at launch.** 12 masks: 4 earned with Loot, 8 at $2.99–$4.99, plus a $9.99 Founder Pack (3 exclusive masks and a Founder badge on the boards). Nothing under $2.99: Stripe's fixed C$0.30 fee would take over 10% of a cheaper item ([Stripe Canada](https://www.stripe.com/en-ca/pricing)). The Planner subscription and season pass come after launch, once there are features worth paying for.

## Monetization implementation

All money code sits behind one `Platform` interface, so the game code never knows which build it is in. The CrazyGames build earns from ads (and later purchases through CrazyGames); the site build earns from Stripe.

### Platform interface (`apps/client/src/platform/index.ts`)

```ts
export interface Platform {
  name: 'site' | 'crazygames';
  init(): Promise<void>;
  loadingStart(): void; loadingStop(): void;
  gameplayStart(): void; gameplayStop(): void;     // call around every run
  showMidgameAd(): Promise<void>;                  // resolves after the ad, or at once if none/no fill
  showRewardedAd(): Promise<boolean>;              // true only if the ad completed
  showBanner(slotId: string): void; hideBanner(slotId: string): void;
  signIn(): Promise<string | null>;                // returns a server session token
  canBuyWithMoney: boolean;
  buy(itemId: string): Promise<'ok' | 'cancelled' | 'error'>;
  onAdStart(cb: () => void): void; onAdEnd(cb: () => void): void;   // mute audio, pause sim
}
```

- `site.ts`: ads are no-ops (`showRewardedAd` hides the rewarded buttons via a flag); `signIn` opens the magic-link screen; `buy` calls `POST /shop/checkout` and redirects to Stripe.
- `crazygames.ts`: loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` and calls `SDK.init()`, wrapping the `ad`, `banner`, `game` and `user` modules ([CrazyGames SDK v3](https://docs.crazygames.com/sdk/html5-v3/intro)). Ads use `SDK.ad.requestAd('midgame' | 'rewarded', callbacks)` ([video ads](https://docs.crazygames.com/sdk/html5-v3/video-ads)). `signIn` uses the user module's auth prompt and `getUserToken()`, then posts the token to `/auth/crazygames`. `canBuyWithMoney = false` until CrazyGames enables in-game purchases for the game.

### Ad placements (CrazyGames build only)

| Placement | Type | Where | Rule |
| --- | --- | --- | --- |
| `after_dry_run` | Midgame | When the player leaves the dry-run results screen | SDK enforces max 1 per 3 minutes; never after rookie job or any ranked screen |
| `scout_cam` | Rewarded | Entry-select screen for a dry run: "Watch an ad: see camera cones this run" | Dry runs only; effect must apply (CrazyGames rejects rewarded buttons with no effect) |
| `loot_bonus` | Rewarded | Shop and week screen: "+100 Loot" | Max 3 per UTC day, enforced by `/rewards/claim` |
| `menu_banner` | Banner | Week screen and shop side panel | Hidden during runs, walk-in and ranked results |

Screens with a rewarded button never also trigger a midgame ad on entry or exit. Audio mutes and the sim stays paused for the whole ad.

**How the code applies this (T18).** The rules live in `apps/client/src/platform/placements.ts` (pure) and `platform/ads.ts` (the ad director every screen change goes through); screens never call ad methods directly.

- A *scene* is one visit to a screen, and it gets at most one ad kind. `after_dry_run` plays when the player leaves a dry run's results or debrief for **Run again** or the **Week** screen (results ↔ debrief stays in the same scene). A Week visit that began with that midgame offers no rewarded button, so the `+100 Loot` button is hidden for that visit. A scene that offered a rewarded button is never left with a midgame.
- Ad-free screens: runs, walk-in, resume, ranked results, ranked debrief and the sign-in gate.
- `Platform` has one extra flag, `hasAds` (false on the site build). It hides the rewarded buttons and the banner slot there. The site's `signIn()` resolves null, because the site signs in with the email form on the gate screen. The CrazyGames gate offers the portal prompt, with the email link as a fallback (for example when an adblocker stops the SDK).
- `menu_banner` is a 728×90 container outside the screen layer. The director waits out CrazyGames' 20-second refresh cooldown before showing it again.
- Builds: `pnpm --filter @one-job/client dev:crazygames` / `build:crazygames` (`vite --mode crazygames`). Only that mode adds the SDK `<script>`, and it builds to `dist-crazygames/`.

### Loot (soft currency)

| Earn | Amount | Spend |
| --- | --- | --- |
| Each dry run finished (first 10 per day) | 20 | Earnable masks: 1,500–3,000 Loot (about 1–2 weeks of normal play) |
| Ranked shot taken | 300 | — |
| Rewarded ad (portal, 3/day) | 100 | — |
| Clean getaway on the shot | 200 bonus | — |

Loot cannot be bought with money in the MVP. That keeps consumer-law exposure low and avoids a premium currency to balance.

### Catalog at launch (`packages/shared/src/catalog.ts`)

| Item | Price | Notes |
| --- | --- | --- |
| Plain balaclava | Free (default) | Everyone starts with it |
| 4 earnable masks (e.g. Hockey, Paper Bag, Clown, Welder) | 1,500–3,000 Loot | Proves the shop to non-payers |
| 5 premium masks (e.g. Chrome Skull, Tiger, Astronaut, Disco, Ghost) | $2.99 each | Seen on boards, share card art, walk-in |
| 3 rare premium masks (e.g. Gold Bar, Neon Oni, Mirror) | $4.99 each | Animated material or glow |
| Founder Pack | $9.99 | 3 exclusive masks + permanent Founder badge on the boards; sold only for the first 8 weeks |

All designs are original; no real brands, characters or logos.

### Stripe flow (site build)

1. Client calls `platform.buy(itemId)` → `POST /shop/checkout`.
2. Server creates a Checkout Session (mode `payment`, the item's price, `client_reference_id` = user id, success and cancel URLs back to the shop) and returns its URL.
3. Client redirects; Stripe takes payment.
4. Stripe calls `POST /webhooks/stripe`; the server verifies the signature, then in one transaction inserts `purchases` (unique `provider_ref`) and `inventory` rows.
5. The success page polls `GET /me` until the item appears, then auto-equips it.
6. Enable Stripe Tax, or switch to a merchant of record before selling outside Canada at volume (assessment, section 8).

Purchases work only for signed-in users, so items are never lost with a cleared browser.

A full refund in Stripe (by us or by Stripe itself) sends `charge.refunded` to the same webhook, which removes the item from the account and unequips it. A partial refund keeps it.

**How the code applies this (T19).** Catalog and Loot amounts: `packages/shared/src/catalog.ts`; server routes and storage: docs/spec-server.md "T19 implementation notes".

- The shop screen (`ui/screens/shop.ts`, `app/shop-flow.ts`) opens from Title and Week. Loot masks buy at once and are put on; paid masks call `platform.buy()`, which on the site build asks the server for a Checkout URL and goes there. Guests see "Sign in" (the gate, then back to the shop). The CrazyGames build shows paid items as "On our site" until in-game purchases are enabled.
- Back from Stripe, `?shop=success&item=<id>` opens the shop, polls `GET /me` every 2 s (up to about a minute) until the item is owned, then equips it (a pack: its first mask). `?shop=cancel` says nothing was charged. Both are removed from the address bar.
- The preview is the crew model in its idle clip on its own small canvas (`render/preview.ts`), one turn every 8 s, wearing the mask the player clicked.
- `loot_bonus` shows on the week screen and in the shop (CrazyGames build, when the ad director allows it), and only a completed ad is claimed. The menu banner also shows in the shop.
- Dry-run results show "+20 Loot" while today's first 10 are paying.
