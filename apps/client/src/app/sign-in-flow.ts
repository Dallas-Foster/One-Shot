// The sign-in gate (docs/spec-client.md): the email magic link on the site; on CrazyGames the
// portal's login prompt (platform.signIn → POST /auth/crazygames), with the email link as a
// fallback. Either way the session changes and app.ts moves on with 'signedIn'.
import {
  portalSignInError,
  portalSignInModel,
  renderPortalSignIn,
  renderSignIn,
  signInError,
  signInModel,
  type PortalSignInState,
  type SignInPurpose,
  type SignInState,
} from '../ui/screens/sign-in';
import { asApiError } from './api';
import type { AppCtx } from './context';
import type { Screen } from './state';

/**
 * Sign in through the platform; true once the session is a member. prompt: false only picks up
 * a player who is already signed in to the portal. A failed server exchange rejects.
 */
export async function platformSignIn(ctx: AppCtx, prompt: boolean): Promise<boolean> {
  const token = await ctx.platform.signIn({ prompt });
  if (token === null) return false;
  await ctx.session.useToken(token);
  return true;
}

export function enterSignIn(ctx: AppCtx, s: Extract<Screen, { name: 'signIn' }>, id: number): void {
  const purpose: SignInPurpose = s.then === 'walkIn' ? 'shot' : 'friends';
  if (ctx.platform.name === 'crazygames') portalGate(ctx, purpose, id);
  else emailGate(ctx, purpose, id);
}

function portalGate(ctx: AppCtx, purpose: SignInPurpose, id: number): void {
  let state: PortalSignInState = { kind: 'idle' };
  const render = (): void => {
    if (!ctx.isCurrent(id)) return;
    renderPortalSignIn(ctx.dom.screen, portalSignInModel(purpose, state), {
      signIn: () => {
        state = { kind: 'waiting' };
        render();
        platformSignIn(ctx, true).then(
          (ok) => {
            // On success the session listener in app.ts leaves this screen.
            if (!ok) state = { kind: 'cancelled' };
            render();
          },
          (err: unknown) => {
            state = { kind: 'error', message: portalSignInError(asApiError(err).code) };
            render();
          },
        );
      },
      useEmail: () => emailGate(ctx, purpose, id),
      back: () => ctx.dispatch({ type: 'back' }),
    });
  };
  render();
}

function emailGate(ctx: AppCtx, purpose: SignInPurpose, id: number): void {
  let state: SignInState = { kind: 'idle' };
  let email = '';
  const render = (): void => {
    if (!ctx.isCurrent(id)) return;
    renderSignIn(ctx.dom.screen, signInModel(purpose, state), email, {
      send: (value) => {
        email = value;
        state = { kind: 'sending' };
        render();
        ctx.session.startMagic(value).then(
          () => {
            state = { kind: 'sent', email: value };
            render();
          },
          (err: unknown) => {
            state = { kind: 'error', message: signInError(asApiError(err).code) };
            render();
          },
        );
      },
      back: () => ctx.dispatch({ type: 'back' }),
    });
  };
  render();
}
