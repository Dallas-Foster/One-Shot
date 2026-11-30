// Sign-in gate (docs/spec-client.md): explains why, then signs in. On the site that is an email
// magic link: the link opens in a new tab, which shares the session, so this screen moves on by
// itself once it lands. On CrazyGames it is the portal's login prompt (with email as a fallback,
// e.g. when an adblocker stops the SDK).
import { button, chrome, h, mount } from './dom';

export type SignInPurpose = 'shot' | 'friends';
export type SignInState =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent'; email: string }
  | { kind: 'error'; message: string };

export type SignInModel = {
  reason: string;
  status: string;
  sent: boolean;
  busy: boolean;
  error: boolean;
};

export const SIGN_IN_REASONS: Record<SignInPurpose, string> = {
  shot: 'One shot per person. Sign in to lock yours in.',
  friends: 'Sign in to get your friend code and add your crew.',
};

export function signInModel(purpose: SignInPurpose, s: SignInState): SignInModel {
  const base = { reason: SIGN_IN_REASONS[purpose], sent: false, busy: false, error: false };
  switch (s.kind) {
    case 'idle':
      return { ...base, status: 'We email you a sign-in link. No password.' };
    case 'sending':
      return { ...base, busy: true, status: 'Sending…' };
    case 'sent':
      return {
        ...base,
        sent: true,
        status: `Link sent to ${s.email}. Open it in this browser; this screen moves on by itself.`,
      };
    case 'error':
      return { ...base, error: true, status: s.message };
  }
}

/** Plain-language message for a failed magic/start. */
export function signInError(code: string): string {
  if (code === 'bad_request') return 'That email address does not look right.';
  if (code === 'rate_limited') return 'Too many links sent. Wait a few minutes and try again.';
  if (code === 'network') return 'Cannot reach the server. Check your connection.';
  return 'Could not send the link. Try again.';
}

export type SignInActions = { send(email: string): void; back(): void };

export function renderSignIn(
  root: HTMLElement,
  m: SignInModel,
  email: string,
  on: SignInActions,
): void {
  const input = h('input', 'text-input');
  input.type = 'email';
  input.autocomplete = 'email';
  input.placeholder = 'you@example.com';
  input.required = true;
  input.value = email;
  input.disabled = m.busy;
  input.setAttribute('aria-label', 'Email');
  const submit = button(m.sent ? 'Send again' : 'Send link', () => on.send(input.value.trim()), {
    primary: !m.sent,
    disabled: m.busy,
  });
  submit.type = 'submit';
  const form = h('form', 'sign-in-form', input, submit);
  form.addEventListener('submit', (e) => e.preventDefault());

  mount(
    root,
    'sign-in',
    chrome('h2', 'Sign in'),
    h('p', 'detail', m.reason),
    form,
    h('p', m.error ? 'form-status error' : 'form-status', m.status),
    h('nav', 'menu', button('Back', on.back)),
  );
  if (!m.sent && !m.busy) input.focus({ preventScroll: true });
}

export type PortalSignInState =
  | { kind: 'idle' }
  | { kind: 'waiting' }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string };

export type PortalSignInModel = { reason: string; status: string; busy: boolean; error: boolean };

export function portalSignInModel(purpose: SignInPurpose, s: PortalSignInState): PortalSignInModel {
  const base = { reason: SIGN_IN_REASONS[purpose], busy: false, error: false };
  switch (s.kind) {
    case 'idle':
      return { ...base, status: 'Use your CrazyGames account.' };
    case 'waiting':
      return { ...base, busy: true, status: 'Signing in…' };
    case 'cancelled':
      return { ...base, status: 'Not signed in. Try again, or use an email link.' };
    case 'error':
      return { ...base, error: true, status: s.message };
  }
}

/** Plain-language message for a failed POST /auth/crazygames. */
export function portalSignInError(code: string): string {
  if (code === 'too_many_accounts') return 'Too many new accounts from here today.';
  if (code === 'network') return 'Cannot reach the server. Check your connection.';
  return 'Could not sign you in. Try again, or use an email link.';
}

export type PortalSignInActions = { signIn(): void; useEmail(): void; back(): void };

export function renderPortalSignIn(
  root: HTMLElement,
  m: PortalSignInModel,
  on: PortalSignInActions,
): void {
  mount(
    root,
    'sign-in',
    chrome('h2', 'Sign in'),
    h('p', 'detail', m.reason),
    h('p', m.error ? 'form-status error' : 'form-status', m.status),
    h(
      'nav',
      'menu',
      button('Sign in with CrazyGames', on.signIn, { primary: true, disabled: m.busy }),
      button('Use email instead', on.useEmail, { disabled: m.busy }),
      button('Back', on.back),
    ),
  );
}
