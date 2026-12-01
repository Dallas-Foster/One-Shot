// After the first screen is up: get a session (offline = practice only), use a sign-in link if the
// page was opened from one, sign in silently on the portal, and find a ranked shot left running.
import type { AppCtx } from './context';
import { recoverShot } from './ranked-after';
import { platformSignIn } from './sign-in-flow';

export async function afterBoot(
  ctx: AppCtx,
  magicToken: string | null,
  onShotFound: () => void,
): Promise<void> {
  const me = await ctx.session.ready();
  if (me === null) return; // offline: practice only
  if (magicToken !== null) {
    await ctx.session.verifyMagic(magicToken).catch((err: unknown) => {
      console.warn('sign-in link did not work:', err);
    });
  }
  // Already signed in to the portal: sign in here too, without a prompt.
  if (!ctx.session.isMember()) {
    await platformSignIn(ctx, false).catch((err: unknown) => {
      console.warn('portal sign-in did not work:', err);
    });
  }
  await recoverShot(ctx, onShotFound);
}
