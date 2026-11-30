// Sign-in gate (docs/spec-client.md): explains why, then signs in. On the site that is an email
// magic link; the CrazyGames login prompt joins with the platform layer (T18). The link opens in
// a new tab, which shares the session, so this screen moves on by itself once it lands.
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
