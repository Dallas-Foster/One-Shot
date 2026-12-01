// Links every screen that needs them shares: the legal pages (static files in public/, served at
// one-job.dev/privacy, /terms, /refunds) and "Report a bug", an email to support prefilled with
// what helps reproduce a problem.
import { h } from './screens/dom';

export const SUPPORT_EMAIL = 'support@one-job.dev';

export const LEGAL_LINKS: readonly { label: string; href: string }[] = [
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
  { label: 'Refunds', href: '/refunds' },
];

export type BugContext = { build: string; release: string; screen: string; userAgent: string };

/** A mailto link to support with the build, page and browser filled in under the player's notes. */
export function bugReportHref(c: BugContext): string {
  const body = [
    'What happened:',
    '',
    'What you expected:',
    '',
    '--',
    `Build: ${c.build} ${c.release}`,
    `Screen: ${c.screen}`,
    `Browser: ${c.userAgent}`,
  ].join('\n');
  const q = `subject=${encodeURIComponent('ONE JOB bug report')}&body=${encodeURIComponent(body)}`;
  return `mailto:${SUPPORT_EMAIL}?${q}`;
}

/** The browser context for a bug report (read when the link is clicked, not at build time). */
export function bugContext(screen: string): BugContext {
  return {
    build: import.meta.env.MODE,
    release: typeof __RELEASE__ === 'string' ? __RELEASE__ : 'dev',
    screen,
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
  };
}

function link(label: string, href: string): HTMLAnchorElement {
  const a = h('a', '', label);
  a.href = href;
  if (!href.startsWith('mailto:')) {
    a.target = '_blank';
    a.rel = 'noopener';
  }
  return a;
}

/** Footer: Privacy · Terms · Refunds · Report a bug. */
export function legalFooter(screen: string): HTMLElement {
  const bug = link('Report a bug', bugReportHref(bugContext(screen)));
  bug.addEventListener('click', () => {
    bug.href = bugReportHref(bugContext(screen)); // fresh context when it is used
  });
  const parts: (HTMLElement | string)[] = [];
  for (const l of LEGAL_LINKS) parts.push(link(l.label, l.href), ' · ');
  parts.push(bug);
  return h('footer', 'legal', ...parts);
}

/** Under the shop's buy buttons: what a purchase is, with the terms that apply. */
export function purchaseNote(): HTMLElement {
  return h(
    'p',
    'legal purchase-note',
    'Cosmetic only, never an advantage. Delivered instantly, so by buying you agree to immediate delivery under the ',
    link('Terms', '/terms'),
    ' and ',
    link('Refund policy', '/refunds'),
    '.',
  );
}
